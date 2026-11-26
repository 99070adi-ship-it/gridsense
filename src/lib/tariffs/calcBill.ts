/**
 * Indian industrial tariff engine (ARCHITECTURE.md §9): energy × time-of-day multiplier
 * + max-demand (kVA) charge + fixed ± power-factor adjustment.
 *
 * Plant demand is the sum of each machine's kva_max per interval. Machine peaks within
 * an interval need not coincide, so this can read higher than the utility's meter.
 */
import { zonedParts, zonedToUtc } from "@/lib/analytics/timeRanges";

export type TodSlab = { from: string; to: string; multiplier: number };

export type PfIncentive = {
  incentiveAtOrAbove: number;
  incentivePct: number; // of the energy charge
  penaltyBelow: number;
  penaltyPct: number;
};

export type Tariff = {
  energyRate: number;
  todSlabs: TodSlab[];
  demandCharge: number;
  contractDemandKva: number;
  pfIncentive?: PfIncentive | null;
  fixedMonthly: number;
  /** Billed demand never drops below this share of contract demand. */
  demandFloor?: number;
};

export type Interval = {
  machineId: string;
  ts: Date;
  kwh: number;
  kvaMax: number;
  powerFactor?: number | null;
};

export type TimeWindow = { from: string; to: string }; // 'HH:MM', may wrap midnight

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

export function inWindow(minutes: number, w: TimeWindow): boolean {
  const from = toMinutes(w.from);
  const to = toMinutes(w.to);
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

export function todMultiplier(ts: Date, slabs: TodSlab[], timeZone: string): number {
  const { minutes } = zonedParts(ts, timeZone);
  return slabs.find((s) => inWindow(minutes, s))?.multiplier ?? 1;
}

export const intervalCost = (kwh: number, ts: Date, tariff: Tariff, timeZone: string) =>
  kwh * tariff.energyRate * todMultiplier(ts, tariff.todSlabs, timeZone);

export type Bill = {
  kwh: number;
  energyCharge: number; // at the flat rate
  todAdjustment: number;
  maxDemandKva: number;
  billedDemandKva: number;
  demandCharge: number;
  fixedCharge: number;
  powerFactor: number | null;
  pfAdjustment: number; // negative is an incentive
  total: number;
  /** Per machine: exact energy cost, plus demand charge by share of kVA at the peak interval. */
  machines: Record<string, { kwh: number; energyCost: number; demandCost: number }>;
};

/** Bill for one calendar month of one plant's intervals. */
export function calcMonthlyBill(intervals: Interval[], tariff: Tariff, timeZone: string): Bill {
  const machines: Bill["machines"] = {};
  const demandByTs = new Map<number, number>();
  let kwh = 0;
  let todCost = 0;
  let pfWeighted = 0;
  let pfKwh = 0;

  for (const i of intervals) {
    const cost = intervalCost(i.kwh, i.ts, tariff, timeZone);
    kwh += i.kwh;
    todCost += cost;
    const m = (machines[i.machineId] ??= { kwh: 0, energyCost: 0, demandCost: 0 });
    m.kwh += i.kwh;
    m.energyCost += cost;
    demandByTs.set(i.ts.getTime(), (demandByTs.get(i.ts.getTime()) ?? 0) + i.kvaMax);
    if (i.powerFactor != null) {
      pfWeighted += i.powerFactor * i.kwh;
      pfKwh += i.kwh;
    }
  }

  let peakTs: number | null = null;
  let maxDemandKva = 0;
  for (const [ts, kva] of demandByTs) {
    if (kva > maxDemandKva) [peakTs, maxDemandKva] = [ts, kva];
  }

  const billedDemandKva = Math.max(maxDemandKva, (tariff.demandFloor ?? 0.75) * tariff.contractDemandKva);
  const demandCharge = billedDemandKva * tariff.demandCharge;

  for (const i of intervals) {
    if (i.ts.getTime() === peakTs && maxDemandKva > 0) {
      machines[i.machineId].demandCost += (i.kvaMax / maxDemandKva) * demandCharge;
    }
  }

  const powerFactor = pfKwh > 0 ? pfWeighted / pfKwh : null;
  const pf = tariff.pfIncentive;
  let pfAdjustment = 0;
  if (pf && powerFactor !== null) {
    if (powerFactor >= pf.incentiveAtOrAbove) pfAdjustment = -(todCost * pf.incentivePct) / 100;
    else if (powerFactor < pf.penaltyBelow) pfAdjustment = (todCost * pf.penaltyPct) / 100;
  }

  const energyCharge = kwh * tariff.energyRate;
  return {
    kwh,
    energyCharge,
    todAdjustment: todCost - energyCharge,
    maxDemandKva,
    billedDemandKva,
    demandCharge,
    fixedCharge: tariff.fixedMonthly,
    powerFactor,
    pfAdjustment,
    total: todCost + demandCharge + tariff.fixedMonthly + pfAdjustment,
    machines,
  };
}

/**
 * "What if we move the furnace to night?" Each selected machine's load in fromWindow is
 * replayed, same day and same shape, in toWindow (wrapping if toWindow is shorter).
 * Intervals are one month of one plant. Advice only; nothing is controlled.
 */
export function simulateShift(args: {
  intervals: Interval[];
  tariff: Tariff;
  timeZone: string;
  machineIds: string[];
  fromWindow: TimeWindow;
  toWindow: TimeWindow;
  intervalMinutes?: number;
}) {
  const { intervals, tariff, timeZone, fromWindow, toWindow, intervalMinutes = 15 } = args;
  const selected = new Set(args.machineIds);

  const slots: number[] = [];
  for (let m = 0; m < 1440; m += intervalMinutes) if (inWindow(m, toWindow)) slots.push(m);
  if (slots.length === 0) throw new Error("toWindow contains no intervals");

  const used = new Map<string, number>();
  const shifted = intervals.map((i) => {
    if (!selected.has(i.machineId)) return i;
    const local = zonedParts(i.ts, timeZone);
    if (!inWindow(local.minutes, fromWindow) || inWindow(local.minutes, toWindow)) return i;
    const key = `${i.machineId}|${local.date}`;
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    return { ...i, ts: zonedToUtc(local.date, slots[n % slots.length], timeZone) };
  });

  const before = calcMonthlyBill(intervals, tariff, timeZone);
  const after = calcMonthlyBill(shifted, tariff, timeZone);
  return { before, after, savingInr: before.total - after.total };
}
