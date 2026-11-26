/** Raw intervals → hourly and daily rollups. Used by the seed now and by the cron in M7. */
import type { MachineState } from "@/lib/db/schema";
import { intervalCost, type Tariff } from "@/lib/tariffs/calcBill";
import { zonedParts } from "./timeRanges";

export type Reading = {
  machineId: string;
  ts: Date;
  kwh: number;
  kwAvg: number;
  kwMax: number;
  kvaMax: number;
  powerFactor: number;
  state: MachineState;
};

export type Bucket = {
  machineId: string;
  kwh: number;
  idleKwh: number;
  kwMax: number;
  kvaMax: number;
  runMin: number;
  idleMin: number;
  offMin: number;
  faultMin: number;
};

const MINUTES = { running: "runMin", idle: "idleMin", off: "offMin", fault: "faultMin" } as const;

function add(b: Bucket, r: Reading, intervalMinutes: number) {
  b.kwh += r.kwh;
  if (r.state === "idle") b.idleKwh += r.kwh;
  b.kwMax = Math.max(b.kwMax, r.kwMax);
  b.kvaMax = Math.max(b.kvaMax, r.kvaMax);
  b[MINUTES[r.state]] += intervalMinutes;
}

const empty = (machineId: string): Bucket => ({
  machineId,
  kwh: 0,
  idleKwh: 0,
  kwMax: 0,
  kvaMax: 0,
  runMin: 0,
  idleMin: 0,
  offMin: 0,
  faultMin: 0,
});

export function rollup(readings: Reading[], tariff: Tariff, timeZone: string, intervalMinutes = 15) {
  const hourly = new Map<string, Bucket & { hour: Date }>();
  const daily = new Map<string, Bucket & { day: string; costInr: number }>();

  for (const r of readings) {
    const local = zonedParts(r.ts, timeZone);
    // Truncate to the local hour (matters for half-hour offsets such as IST).
    const hour = new Date(Math.floor(r.ts.getTime() / 60_000) * 60_000 - (local.minutes % 60) * 60_000);

    const hKey = `${r.machineId}|${hour.getTime()}`;
    let h = hourly.get(hKey);
    if (!h) hourly.set(hKey, (h = { ...empty(r.machineId), hour }));
    add(h, r, intervalMinutes);

    const dKey = `${r.machineId}|${local.date}`;
    let d = daily.get(dKey);
    if (!d) daily.set(dKey, (d = { ...empty(r.machineId), day: local.date, costInr: 0 }));
    add(d, r, intervalMinutes);
    d.costInr += intervalCost(r.kwh, r.ts, tariff, timeZone);
  }
  return { hourly: [...hourly.values()], daily: [...daily.values()] };
}
