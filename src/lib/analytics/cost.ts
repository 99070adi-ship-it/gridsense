/** Tariff-aware cost and what-ifs. Partial months pro-rate the demand and fixed charges. */
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  simulateShift,
  type Interval,
  type PfIncentive,
  type Tariff,
  type TimeWindow,
  type TodSlab,
} from "@/lib/tariffs/calcBill";
import { instants, machineFilters, resolve, rows, today, type Ctx, type Filters } from "./context";
import { addDays, dayCount, minDate, type DateRange, type TimeRange } from "./timeRanges";

export async function loadTariffs(tx: Db) {
  const found = await rows<Record<string, unknown>>(
    tx,
    sql`select plant_id::text as plant_id, name, energy_rate_inr_per_kwh::float8 as rate, tod_slabs,
          demand_charge_inr_per_kva::float8 as demand, contract_demand_kva::float8 as contract, pf_incentive,
          fixed_monthly_inr::float8 as fixed from tariffs order by valid_from`,
  );
  return new Map(
    found.map((f) => [
      f.plant_id as string,
      {
        name: f.name as string,
        energyRate: f.rate as number,
        todSlabs: f.tod_slabs as TodSlab[],
        demandCharge: f.demand as number,
        contractDemandKva: f.contract as number,
        pfIncentive: f.pf_incentive as PfIncentive | null,
        fixedMonthly: f.fixed as number,
      } satisfies Tariff & { name: string },
    ]),
  );
}

function monthsIn(range: DateRange) {
  const out: { month: string; from: string; to: string; share: number }[] = [];
  let from = range.from;
  while (from <= range.to) {
    const first = `${from.slice(0, 7)}-01`;
    const last = addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1);
    const to = minDate(last, range.to);
    out.push({
      month: from.slice(0, 7),
      from,
      to,
      share: dayCount({ from, to }) / dayCount({ from: first, to: last }),
    });
    from = addDays(last, 1);
  }
  return out;
}

export type CostLine = {
  plantId: string;
  plant: string;
  month: string;
  kwh: number;
  energyCharge: number;
  todAdjustment: number;
  maxDemandKva: number;
  demandCharge: number;
  fixedCharge: number;
  pfAdjustment: number;
  total: number;
};

export async function costBreakdown(
  tx: Db,
  ctx: Ctx,
  q: { range: TimeRange; filters?: Pick<Filters, "plantIds"> },
) {
  const full = resolve(ctx, q.range);
  const range = { from: full.from, to: minDate(full.to, today(ctx)) };
  if (range.from > range.to)
    return { range: full, lines: [] as CostLine[], total: 0, notes: ["No data yet for this period."] };
  if (dayCount(range) > 400) throw new Error("Cost breakdown is limited to 400 days.");
  const tariffs = await loadTariffs(tx);
  const plants = await rows<{ id: string; name: string }>(
    tx,
    sql`select id::text, name from plants order by name desc`,
  );
  const lines: CostLine[] = [];

  for (const part of monthsIn(range)) {
    const { start, end } = instants(ctx, part);
    const energy = await rows<{ plant: string; kwh: number; cost: number }>(
      tx,
      sql`select m.plant_id::text as plant, sum(d.kwh)::float8 as kwh, sum(d.cost_inr)::float8 as cost
          from energy_daily d join machines m on m.id = d.machine_id
          where d.day between ${part.from} and ${part.to} group by 1`,
    );
    const demand = await rows<{ plant: string; kva: number; pf: number | null }>(
      tx,
      sql`select plant, max(kva)::float8 as kva, (sum(pf_kwh) / nullif(sum(kwh), 0))::float8 as pf from (
            select m.plant_id::text as plant, r.ts, sum(r.kva_max) as kva, sum(r.power_factor * r.kwh) as pf_kwh, sum(r.kwh) as kwh
            from energy_readings r join machines m on m.id = r.machine_id
            where r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz group by 1, 2) t group by 1`,
    );
    for (const plant of plants) {
      if (q.filters?.plantIds?.length && !q.filters.plantIds.includes(plant.id)) continue;
      const tariff = tariffs.get(plant.id);
      const e = energy.find((x) => x.plant === plant.id);
      if (!tariff || !e) continue;
      const d = demand.find((x) => x.plant === plant.id);
      const kva = d?.kva ?? 0;
      const demandCharge = Math.max(kva, 0.75 * tariff.contractDemandKva) * tariff.demandCharge * part.share;
      const pf = tariff.pfIncentive;
      let pfAdjustment = 0;
      if (pf && d?.pf != null) {
        if (d.pf >= pf.incentiveAtOrAbove) pfAdjustment = (-e.cost * pf.incentivePct) / 100;
        else if (d.pf < pf.penaltyBelow) pfAdjustment = (e.cost * pf.penaltyPct) / 100;
      }
      const energyCharge = e.kwh * tariff.energyRate;
      const fixedCharge = tariff.fixedMonthly * part.share;
      lines.push({
        plantId: plant.id,
        plant: plant.name,
        month: part.month,
        kwh: e.kwh,
        energyCharge,
        todAdjustment: e.cost - energyCharge,
        maxDemandKva: kva,
        demandCharge,
        fixedCharge,
        pfAdjustment,
        total: e.cost + demandCharge + fixedCharge + pfAdjustment,
      });
    }
  }
  const partial = monthsIn(range).some((m) => m.share < 1);
  return {
    range,
    lines,
    total: lines.reduce((a, l) => a + l.total, 0),
    notes: [
      "Sample tariff. Demand is summed from machine meters and can read higher than the utility meter.",
      ...(partial ? ["Part months pro-rate demand and fixed charges by days covered."] : []),
    ],
  };
}

export type Scenario =
  | { type: "shift_load"; machineIds: string[]; fromWindow: TimeWindow; toWindow: TimeWindow }
  | { type: "cut_idle"; percent: number; machineIds?: string[] }
  | { type: "fix_power_factor"; targetPf: number }
  | { type: "replace_motor"; machineId: string; newRatedKw: number };

export async function simulateSavings(tx: Db, ctx: Ctx, q: { scenario: Scenario; range: TimeRange }) {
  const full = resolve(ctx, q.range);
  // Whole days only, so a monthly projection is not diluted by today.
  const range = { from: full.from, to: minDate(full.to, addDays(today(ctx), -1)) };
  if (range.from > range.to) throw new Error("The range has no complete day yet.");
  const days = dayCount(range);
  const result = (
    savingInr: number,
    savingKwh: number,
    assumptions: string[],
    detail: Record<string, unknown> = {},
  ) => ({
    range,
    savingInr,
    monthlySavingInr: (savingInr / days) * 30,
    savingKwh,
    assumptions: [
      ...assumptions,
      "Estimate on the sample tariff. GridSense advises only; it does not control machines.",
    ],
    ...detail,
  });
  const s = q.scenario;

  if (s.type === "cut_idle" || s.type === "replace_motor") {
    const filters = { machineIds: s.type === "cut_idle" ? s.machineIds : [s.machineId] };
    const [t] = await rows<{ kwh: number; idle_kwh: number; cost: number; idle_cost: number; rated: number }>(
      tx,
      sql`select coalesce(sum(d.kwh), 0)::float8 as kwh, coalesce(sum(d.idle_kwh), 0)::float8 as idle_kwh,
            coalesce(sum(d.cost_inr), 0)::float8 as cost,
            coalesce(sum(case when d.kwh > 0 then d.cost_inr * d.idle_kwh / d.kwh else 0 end), 0)::float8 as idle_cost,
            max(m.rated_kw)::float8 as rated
          from energy_daily d join machines m on m.id = d.machine_id
          where d.day between ${range.from} and ${range.to} and ${machineFilters(filters)}`,
    );
    if (s.type === "cut_idle") {
      const f = s.percent / 100;
      return result(t.idle_cost * f, t.idle_kwh * f, [
        `Idle energy reduced by ${s.percent}%.`,
        "Demand charge unchanged.",
      ]);
    }
    if (!t.rated) throw new Error("No data for that machine in this range.");
    const f = 1 - s.newRatedKw / t.rated;
    return result(t.cost * f, t.kwh * f, [
      `Replacement draws power in proportion to rating (${s.newRatedKw} kW vs ${t.rated} kW) at the same load factor.`,
      "Excludes purchase cost and demand charge changes.",
    ]);
  }

  if (s.type === "fix_power_factor") {
    const bill = await costBreakdown(tx, ctx, { range });
    const tariffs = await loadTariffs(tx);
    const { start, end } = instants(ctx, range);
    const pfs = await rows<{ plant: string; pf: number }>(
      tx,
      sql`select m.plant_id::text as plant, (sum(r.power_factor * r.kwh) / nullif(sum(r.kwh), 0))::float8 as pf
          from energy_readings r join machines m on m.id = r.machine_id
          where r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz group by 1`,
    );
    let saving = 0;
    for (const line of bill.lines) {
      const tariff = tariffs.get(line.plantId)!;
      const current = pfs.find((p) => p.plant === line.plantId)?.pf ?? s.targetPf;
      const target = Math.max(current, s.targetPf);
      const energy = line.energyCharge + line.todAdjustment;
      const pf = tariff.pfIncentive;
      const adj = pf && target >= pf.incentiveAtOrAbove ? (-energy * pf.incentivePct) / 100 : 0;
      const floor = 0.75 * tariff.contractDemandKva;
      const demandCut =
        (Math.max(line.maxDemandKva, floor) - Math.max((line.maxDemandKva * current) / target, floor)) /
        Math.max(line.maxDemandKva, floor);
      saving += line.pfAdjustment - adj + line.demandCharge * demandCut;
    }
    return result(saving, 0, [
      `Power factor raised to ${s.targetPf}.`,
      "Excludes the cost of capacitor banks.",
    ]);
  }

  if (days > 100) throw new Error("Load-shift simulation is limited to 100 days.");
  const tariffs = await loadTariffs(tx);
  const plants = await rows<{ plant: string }>(
    tx,
    sql`select distinct m.plant_id::text as plant from machines m where ${machineFilters({ machineIds: s.machineIds })}`,
  );
  if (plants.length === 0) throw new Error("No matching machines.");
  let saving = 0;
  let energySaving = 0;
  let peakBefore = 0;
  let peakAfter = 0;
  for (const { plant } of plants) {
    for (const part of monthsIn(range)) {
      const { start, end } = instants(ctx, part);
      const found = await rows<{ machine: string; ms: number; kwh: number; kva: number }>(
        tx,
        sql`select r.machine_id::text as machine, (extract(epoch from r.ts) * 1000)::float8 as ms,
              r.kwh::float8 as kwh, r.kva_max::float8 as kva
            from energy_readings r join machines m on m.id = r.machine_id
            where m.plant_id = ${plant}::uuid and r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz`,
      );
      const intervals: Interval[] = found.map((f) => ({
        machineId: f.machine,
        ts: new Date(f.ms),
        kwh: f.kwh,
        kvaMax: f.kva,
      }));
      const out = simulateShift({ intervals, tariff: tariffs.get(plant)!, timeZone: ctx.timezone, ...s });
      const energy = out.before.todAdjustment - out.after.todAdjustment;
      energySaving += energy;
      saving += energy + (out.before.demandCharge - out.after.demandCharge) * part.share;
      peakBefore = Math.max(peakBefore, out.before.maxDemandKva);
      peakAfter = Math.max(peakAfter, out.after.maxDemandKva);
    }
  }
  return result(
    saving,
    0,
    [
      `Load moved from ${s.fromWindow.from}–${s.fromWindow.to} to ${s.toWindow.from}–${s.toWindow.to}, same day and same shape.`,
      "Same energy; only the time of use changes. Check staffing and process constraints.",
    ],
    { energyChargeSavingInr: energySaving, maxDemandKvaBefore: peakBefore, maxDemandKvaAfter: peakAfter },
  );
}
