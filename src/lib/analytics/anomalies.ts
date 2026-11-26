import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { instants, machineFilters, resolve, rows, type Ctx, type Filters } from "./context";
import { addDays, type DateRange, type TimeRange } from "./timeRanges";

export type AnomalyKind = "power_vs_baseline" | "idle" | "demand_peak" | "pf";

/**
 * Baseline: the 30 days ending 90 days before the range starts. A nearer baseline would
 * absorb slow wear into itself and hide it.
 */
export const baselineFor = (range: DateRange): DateRange => ({
  from: addDays(range.from, -120),
  to: addDays(range.from, -91),
});

export async function powerVsBaseline(tx: Db, ctx: Ctx, range: DateRange, filters?: Filters) {
  const baseline = baselineFor(range);
  const period = (r: DateRange) => sql`
    select m.id, sum(d.kwh)::float8 as kwh, sum(d.idle_kwh)::float8 as idle_kwh, sum(d.run_min)::float8 / 60 as run_h,
      sum(d.cost_inr)::float8 as cost
    from energy_daily d join machines m on m.id = d.machine_id
    where d.day between ${r.from} and ${r.to} and ${machineFilters(filters)} group by m.id`;
  const units = (r: DateRange) => sql`
    select machine_id as id, sum(units_good)::float8 as units from production_output
    where day between ${r.from} and ${r.to} and machine_id is not null group by 1`;

  const found = await rows<Record<string, number | string | null>>(
    tx,
    sql`with c as (${period(range)}), b as (${period(baseline)}), cu as (${units(range)}), bu as (${units(baseline)})
        select m.id::text, m.name, c.kwh, c.idle_kwh, c.run_h, c.cost, cu.units, b.kwh as b_kwh, b.idle_kwh as b_idle_kwh,
          b.run_h as b_run_h, bu.units as b_units
        from c join b on b.id = c.id join machines m on m.id = c.id
        left join cu on cu.id = c.id left join bu on bu.id = c.id`,
  );

  return found
    .map((f) => {
      const perUnit = Number(f.units) > 0 && Number(f.b_units) > 0;
      // Energy per good unit where output is logged, otherwise running load.
      const current = perUnit
        ? Number(f.kwh) / Number(f.units)
        : (Number(f.kwh) - Number(f.idle_kwh)) / Number(f.run_h);
      const base = perUnit
        ? Number(f.b_kwh) / Number(f.b_units)
        : (Number(f.b_kwh) - Number(f.b_idle_kwh)) / Number(f.b_run_h);
      // Energy above what the baseline intensity would have used for the same output or run time.
      const excessKwh = Math.max(0, (current - base) * Number(perUnit ? f.units : f.run_h));
      return {
        excessKwh,
        excessCostInr: Number(f.kwh) > 0 ? (Number(f.cost) * excessKwh) / Number(f.kwh) : 0,
        machineId: f.id as string,
        machine: f.name as string,
        basis: perUnit ? "kWh per unit" : "average running kW",
        current,
        baseline: base,
        deviationPct: ((current - base) / base) * 100,
      };
    })
    .filter((r) => Number.isFinite(r.deviationPct))
    .sort((a, b) => b.deviationPct - a.deviationPct);
}

export async function idleRanking(tx: Db, ctx: Ctx, range: DateRange, filters?: Filters) {
  return rows<{
    machineId: string;
    machine: string;
    idleKwh: number;
    idleCostInr: number;
    idleHours: number;
    sundayShare: number | null;
    sundayIdleKwh: number;
    sundayIdleCostInr: number;
  }>(
    tx,
    sql`select m.id::text as "machineId", m.name as machine, sum(d.idle_kwh)::float8 as "idleKwh",
          sum(case when d.kwh > 0 then d.cost_inr * d.idle_kwh / d.kwh else 0 end)::float8 as "idleCostInr",
          (sum(d.idle_min) / 60.0)::float8 as "idleHours",
          (sum(d.idle_kwh) filter (where extract(dow from d.day) = 0) / nullif(sum(d.idle_kwh), 0))::float8 as "sundayShare",
          coalesce(sum(d.idle_kwh) filter (where extract(dow from d.day) = 0), 0)::float8 as "sundayIdleKwh",
          coalesce(sum(case when d.kwh > 0 then d.cost_inr * d.idle_kwh / d.kwh else 0 end)
            filter (where extract(dow from d.day) = 0), 0)::float8 as "sundayIdleCostInr"
        from energy_daily d join machines m on m.id = d.machine_id
        where d.day between ${range.from} and ${range.to} and ${machineFilters(filters)}
        group by 1, 2 order by 3 desc`,
  );
}

export async function demandPeaks(tx: Db, ctx: Ctx, range: DateRange, filters?: Filters, top = 5) {
  const { start, end } = instants(ctx, range);
  // The highest interval of each day, so one long peak does not fill the whole list.
  const peaks = await rows<{
    plantId: string;
    plant: string;
    ts: string;
    localTime: string;
    kva: number;
    contractKva: number;
  }>(
    tx,
    sql`with t as (
          select m.plant_id, r.ts, (r.ts at time zone ${ctx.timezone})::date as day, sum(r.kva_max) as kva
          from energy_readings r join machines m on m.id = r.machine_id
          where r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz and ${machineFilters(filters)}
          group by 1, 2, 3),
        daily as (select distinct on (plant_id, day) plant_id, ts, kva from t order by plant_id, day, kva desc)
        select d.plant_id::text as "plantId", p.name as plant,
          to_char(d.ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as ts,
          to_char(d.ts at time zone ${ctx.timezone}, 'YYYY-MM-DD HH24:MI') as "localTime", d.kva::float8 as kva,
          (select contract_demand_kva::float8 from tariffs x where x.plant_id = d.plant_id order by valid_from desc limit 1) as "contractKva"
        from daily d join plants p on p.id = d.plant_id order by d.kva desc limit ${top}`,
  );
  return Promise.all(
    peaks.map(async (p) => ({
      ...p,
      contributors: await rows<{ machine: string; kva: number }>(
        tx,
        sql`select m.name as machine, r.kva_max::float8 as kva from energy_readings r join machines m on m.id = r.machine_id
            where r.ts = ${p.ts}::timestamptz and m.plant_id = ${p.plantId}::uuid order by r.kva_max desc limit 4`,
      ),
    })),
  );
}

export async function lowPowerFactor(tx: Db, ctx: Ctx, range: DateRange, filters?: Filters) {
  const { start, end } = instants(ctx, range);
  return rows<{ machineId: string; machine: string; powerFactor: number; kwh: number }>(
    tx,
    sql`select m.id::text as "machineId", m.name as machine,
          (sum(r.power_factor * r.kwh) / nullif(sum(r.kwh), 0))::float8 as "powerFactor", sum(r.kwh)::float8 as kwh
        from energy_readings r join machines m on m.id = r.machine_id
        where r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz and ${machineFilters(filters)}
        group by 1, 2 having sum(r.power_factor * r.kwh) / nullif(sum(r.kwh), 0) < 0.9 order by 3`,
  );
}

export async function findAnomalies(
  tx: Db,
  ctx: Ctx,
  q: { kind: AnomalyKind; range: TimeRange; filters?: Filters; top?: number },
) {
  const range = resolve(ctx, q.range);
  const top = q.top ?? 5;
  switch (q.kind) {
    case "power_vs_baseline":
      return {
        kind: q.kind,
        range,
        baseline: baselineFor(range),
        findings: (await powerVsBaseline(tx, ctx, range, q.filters)).slice(0, top),
        flagAbovePct: 15,
      };
    case "idle":
      return { kind: q.kind, range, findings: (await idleRanking(tx, ctx, range, q.filters)).slice(0, top) };
    case "demand_peak":
      return { kind: q.kind, range, findings: await demandPeaks(tx, ctx, range, q.filters, top) };
    case "pf":
      return {
        kind: q.kind,
        range,
        findings: (await lowPowerFactor(tx, ctx, range, q.filters)).slice(0, top),
      };
  }
}
