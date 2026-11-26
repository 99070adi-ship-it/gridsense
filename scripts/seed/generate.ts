/**
 * Deterministic 15-minute readings, seeded by (machine, date). The CNC-07 drift and the
 * demand spikes are placed relative to "today", so those move as the seed date moves.
 *
 * Planted stories: (1) Compressor 3 idles all Sunday. (2) CNC-07 drifts up to +18% over
 * the last 90 days at unchanged output. (3) The furnace often melts 18:00–22:00.
 * (4) Line 2 uses ~10% less power from the March 2026 retrofit. (5) Two demand spikes.
 */
import type { Reading } from "../../src/lib/analytics/rollup";
import { addDays, dayCount, weekday, zonedToUtc } from "../../src/lib/analytics/timeRanges";
import type { MachineState } from "../../src/lib/db/schema";
import { MACHINES, seedId, TIME_ZONE, type SeedMachine } from "./factory";

export const HISTORY_START = "2024-12-01";
export const RETROFIT_DATE = "2026-03-15";

function rngFor(key: string) {
  let a = 2166136261;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The most recent Tuesday before yesterday, and the Tuesday 13 weeks before it. */
export function spikeDates(today: string): [string, string] {
  let d = addDays(today, -2);
  while (weekday(d) !== 2) d = addDays(d, -1);
  return [addDays(d, -91), d];
}

export type DayDowntime = { machineKey: string; date: string; startMinute: number; durationMin: number };

export type MachineDay = {
  readings: Reading[];
  /** Shift C spans midnight: cLate is 22:00–24:00, cEarly is 00:00–06:00 (previous day's shift). */
  runMinutes: { A: number; B: number; cEarly: number; cLate: number };
  downtime: DayDowntime | null;
};

const LOAD: Record<SeedMachine["type"], number> = {
  compressor: 0.68,
  injection_molder: 0.56,
  cnc: 0.5,
  furnace: 0.82,
  chiller: 0.6,
  pump: 0.76,
  conveyor: 0.6,
  boiler: 0.5,
};
const IDLE_LOAD: Record<SeedMachine["type"], number> = {
  compressor: 0.34,
  injection_molder: 0.15,
  cnc: 0.12,
  furnace: 0.06,
  chiller: 0.2,
  pump: 0.4,
  conveyor: 0.25,
  boiler: 0.15,
};

/**
 * One machine for one calendar day.
 */
export function machineDay(machine: SeedMachine, date: string, today: string): MachineDay {
  const rnd = rngFor(`${machine.key}|${date}`);
  const sunday = weekday(date) === 0;
  const month = Number(date.slice(5, 7));
  const machineId = seedId(`machine:${machine.key}`);
  const midnight = zonedToUtc(date, 0, TIME_ZONE).getTime();

  const downtime: DayDowntime | null =
    rnd() < 0.015
      ? {
          machineKey: machine.key,
          date,
          startMinute: 360 + Math.floor(rnd() * 40) * 15,
          durationMin: 60 + Math.floor(rnd() * 12) * 15,
        }
      : null;

  // Year-on-year demand growth, so per-unit comparisons differ from raw kWh.
  const growth = date >= "2025-12-01" ? 1.04 : 1;
  const dayFactor = (0.95 + rnd() * 0.1) * growth;

  let powerFactorOfDay = 1;
  if (machine.line === "l2" && date >= RETROFIT_DATE) powerFactorOfDay *= 0.9;
  if (machine.key === "cnc7") {
    const into = dayCount({ from: addDays(today, -90), to: date }) - 1;
    powerFactorOfDay *= 1 + 0.18 * Math.min(1, Math.max(0, into / 90));
  }
  if (machine.type === "chiller" && month >= 4 && month <= 6) powerFactorOfDay *= 1.3;

  // The furnace runs a day heat, and on most days a second heat across the evening peak.
  const furnaceEvening = rnd() < 0.7;
  const [s1, s2] = spikeDates(today);
  const spikeDay = date === s1 || date === s2;

  const readings: Reading[] = [];
  const runMinutes = { A: 0, B: 0, cEarly: 0, cLate: 0 };

  for (let minute = 0; minute < 1440; minute += 15) {
    const hour = minute / 60;
    const shift = hour >= 6 && hour < 14 ? "A" : hour >= 14 && hour < 22 ? "B" : "C";
    const noise = rnd();
    let state: MachineState;

    switch (machine.type) {
      case "furnace":
        if (sunday) state = "off";
        else if (
          (hour >= 7 && hour < 15) ||
          (furnaceEvening ? hour >= 18 && hour < 22 : hour >= 22 || hour < 2)
        )
          state = "running";
        else state = hour >= 6 && hour < 22 ? "idle" : "off";
        break;
      case "injection_molder":
      case "cnc":
      case "conveyor":
        if (sunday)
          state = shift === "A" && ["imm1", "imm4", "cnc2", "cnc5"].includes(machine.key) ? "running" : "off";
        else state = noise < (shift === "C" ? 0.2 : 0.08) ? "idle" : "running";
        break;
      case "compressor":
        if (machine.key === "comp3" && sunday)
          state = "idle"; // story 1
        else if (sunday) state = machine.key === "comp1" && shift === "A" ? "running" : "off";
        else state = noise < 0.1 ? "idle" : "running";
        break;
      case "boiler":
        state = sunday || shift === "C" ? "off" : noise < 0.15 ? "idle" : "running";
        break;
      default: // chillers and pumps support the lines
        state = sunday ? (shift === "A" ? "running" : "off") : noise < 0.05 ? "idle" : "running";
    }

    if (downtime && minute >= downtime.startMinute && minute < downtime.startMinute + downtime.durationMin)
      state = "fault";

    const spike =
      spikeDay &&
      minute === 14 * 60 &&
      (machine.key === "furnace" || (machine.type === "compressor" && machine.plant === "pune"));
    if (spike) state = "running"; // story 5: simultaneous starts

    const load =
      state === "running"
        ? LOAD[machine.type]
        : state === "idle"
          ? IDLE_LOAD[machine.type]
          : state === "fault"
            ? 0.03
            : 0;
    const kwAvg = machine.ratedKw * load * dayFactor * powerFactorOfDay * (0.96 + rnd() * 0.08);
    const kwMax = spike
      ? machine.ratedKw * (machine.type === "furnace" ? 1.45 : 2.1)
      : kwAvg * (1.04 + rnd() * 0.08);
    const basePf = machine.type === "pump" ? 0.87 : machine.type === "furnace" ? 0.955 : 0.94;
    const powerFactor = kwAvg === 0 ? 1 : basePf + (rnd() - 0.5) * 0.02;

    readings.push({
      machineId,
      ts: new Date(midnight + minute * 60_000), // IST has no daylight saving
      kwh: round(kwAvg / 4),
      kwAvg: round(kwAvg),
      kwMax: round(kwMax),
      kvaMax: round(kwMax / powerFactor),
      powerFactor: round(powerFactor),
      state,
    });
    if (state === "running") runMinutes[shift !== "C" ? shift : hour < 6 ? "cEarly" : "cLate"] += 15;
  }
  return { readings, runMinutes, downtime };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export type ProductionRow = {
  machineKey: string;
  day: string;
  shift: "A" | "B" | "C";
  productCode: string;
  unitsGood: number;
  unitsRejected: number;
};

export function production(
  machine: SeedMachine,
  date: string,
  shift: "A" | "B" | "C",
  runMinutes: number,
): ProductionRow | null {
  if (!machine.product || !machine.unitsPerHour || runMinutes === 0) return null;
  const rnd = rngFor(`units|${machine.key}|${date}|${shift}`);
  const growth = date >= "2025-12-01" ? 1.04 : 1;
  const made = Math.round((runMinutes / 60) * machine.unitsPerHour * growth * (0.96 + rnd() * 0.08));
  const unitsRejected = Math.round(made * (0.01 + rnd() * 0.03));
  return {
    machineKey: machine.key,
    day: date,
    shift,
    productCode: machine.product,
    unitsGood: made - unitsRejected,
    unitsRejected,
  };
}

export const allDates = (today: string, from = HISTORY_START) =>
  Array.from({ length: dayCount({ from, to: today }) }, (_, i) => addDays(from, i));

export { MACHINES, rngFor };
