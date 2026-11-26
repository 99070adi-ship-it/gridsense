/** Rebuild hourly and daily rollups for a date range. Used after imports and by the cron. */
import { sql } from "drizzle-orm";
import { bulkInsert } from "@/lib/db/bulk";
import type { Db } from "@/lib/db/client";
import * as s from "@/lib/db/schema";
import type { Tariff } from "@/lib/tariffs/calcBill";
import { instants, inList, rows, type Ctx } from "./context";
import { loadTariffs } from "./cost";
import { rollup, type Reading } from "./rollup";
import type { DateRange } from "./timeRanges";

const FLAT: Tariff = { energyRate: 0, todSlabs: [], demandCharge: 0, contractDemandKva: 0, fixedMonthly: 0 };

/** Meters report at different intervals, so state minutes use each machine's typical gap. */
export function intervalMinutes(readings: { ts: Date }[]): number {
  const gaps = readings
    .slice(1, 500)
    .map((r, i) => (r.ts.getTime() - readings[i].ts.getTime()) / 60_000)
    .filter((g) => g > 0)
    .sort((a, b) => a - b);
  return gaps.length ? Math.min(60, Math.max(1, Math.round(gaps[Math.floor(gaps.length / 2)]))) : 15;
}

export async function rollupRange(tx: Db, ctx: Ctx, range: DateRange, machineIds?: string[]) {
  const { start, end } = instants(ctx, range);
  const tariffs = await loadTariffs(tx);
  const machines = await rows<{ id: string; plantId: string }>(
    tx,
    sql`select id::text, plant_id::text as "plantId" from machines ${machineIds?.length ? sql`where id in ${inList(machineIds)}` : sql``}`,
  );
  let written = 0;
  for (const machine of machines) {
    const found = await rows<{
      ms: number;
      kwh: number;
      kw: number | null;
      kwmax: number | null;
      kva: number | null;
      pf: number | null;
      state: Reading["state"];
    }>(
      tx,
      sql`select (extract(epoch from ts) * 1000)::float8 as ms, kwh::float8, kw_avg::float8 as kw, kw_max::float8 as kwmax,
            kva_max::float8 as kva, power_factor::float8 as pf, state from energy_readings
          where machine_id = ${machine.id}::uuid and ts >= ${start}::timestamptz and ts < ${end}::timestamptz order by ts`,
    );
    if (!found.length) continue;
    const readings: Reading[] = found.map((f) => ({
      machineId: machine.id,
      ts: new Date(f.ms),
      kwh: f.kwh,
      kwAvg: f.kw ?? 0,
      kwMax: f.kwmax ?? f.kw ?? 0,
      kvaMax: f.kva ?? 0,
      powerFactor: f.pf ?? 1,
      state: f.state,
    }));
    const out = rollup(
      readings,
      tariffs.get(machine.plantId) ?? FLAT,
      ctx.timezone,
      intervalMinutes(readings),
    );
    await tx.execute(
      sql`delete from energy_hourly where machine_id = ${machine.id}::uuid and hour >= ${start}::timestamptz and hour < ${end}::timestamptz`,
    );
    await tx.execute(
      sql`delete from energy_daily where machine_id = ${machine.id}::uuid and day between ${range.from} and ${range.to}`,
    );
    await bulkInsert(
      tx,
      s.energyHourly,
      out.hourly.map((h) => ({ orgId: ctx.orgId, ...h })),
    );
    await bulkInsert(
      tx,
      s.energyDaily,
      out.daily.map((d) => ({ orgId: ctx.orgId, ...d })),
    );
    written += out.daily.length;
  }
  return written;
}
