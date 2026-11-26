/**
 * The workhorse behind the dashboard and query_metrics (§10.3). Aggregates energy and
 * production separately by the same keys, then derives metrics from the totals.
 * All SQL values are bound parameters; identifiers come only from fixed tables below.
 */
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { inWindow, type TodSlab } from "@/lib/tariffs/calcBill";
import { inList, instants, machineFilters, resolve, rows, today, type Ctx, type Filters } from "./context";
import { computeMetric, type Metric, type Totals } from "./metrics";
import { addDays, dayCount, minDate, type DateRange, type TimeRange } from "./timeRanges";

export const DIMENSIONS = ["plant", "line", "machine", "machine_type", "shift", "product", "state"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const GRAINS = ["hour", "day", "week", "month", "quarter", "year"] as const;
export type Grain = (typeof GRAINS)[number];

export type MetricQuery = {
  metrics: Metric[];
  groupBy?: Dimension[];
  grain?: Grain;
  range: TimeRange;
  filters?: Filters;
  orderBy?: { metric: Metric; direction?: "asc" | "desc" };
  limit?: number;
};

export type MetricRow = {
  bucket?: string;
  keys: Partial<Record<Dimension, string>>;
  ids: Partial<Record<Dimension, string>>;
  values: Partial<Record<Metric, number | null>>;
};

export type MetricResult = { range: DateRange; rows: MetricRow[]; notes: string[] };

const PRODUCT_OF_MACHINE = sql`(select min(product_code) from production_output x where x.machine_id = m.id)`;

const ENERGY_DIMS: Record<Exclude<Dimension, "shift" | "state">, { id: SQL; label: SQL }> = {
  plant: { id: sql`m.plant_id::text`, label: sql`p.name` },
  line: { id: sql`m.line_id::text`, label: sql`coalesce(l.name, 'Utilities (no line)')` },
  machine: { id: sql`m.id::text`, label: sql`m.name` },
  machine_type: { id: sql`m.type`, label: sql`m.type` },
  product: { id: PRODUCT_OF_MACHINE, label: sql`coalesce(${PRODUCT_OF_MACHINE}, 'No product')` },
};

const MACHINE_JOINS = sql`join plants p on p.id = m.plant_id left join lines l on l.id = m.line_id`;

const ZERO: Totals = {
  kwh: 0,
  costInr: 0,
  idleKwh: 0,
  runMin: 0,
  idleMin: 0,
  offMin: 0,
  faultMin: 0,
  peakKw: 0,
  maxDemandKva: 0,
  periodHours: 0,
  unitsGood: 0,
  unitsRejected: 0,
};

type Group = { bucket?: string; keys: MetricRow["keys"]; ids: MetricRow["ids"]; totals: Totals };

const bucketOf = (grain: Grain | undefined, day: SQL) =>
  grain && grain !== "hour" ? sql`date_trunc(${sql.raw(`'${grain}'`)}, ${day})::date::text` : sql`null::text`;

export async function queryMetrics(tx: Db, ctx: Ctx, q: MetricQuery): Promise<MetricResult> {
  const range = resolve(ctx, q.range);
  const dims = [...new Set(q.groupBy ?? [])];
  const filters = q.filters ?? {};
  const notes: string[] = [];
  const groups = new Map<string, Group>();
  const byState = dims.includes("state");
  const hourly = q.grain === "hour" || dims.includes("shift") || Boolean(filters.shiftIds?.length);

  if (q.grain === "hour" && dayCount(range) > 31) throw new Error("Hourly grain is limited to 31 days.");

  const group = (record: Record<string, unknown>): Group => {
    const ids: MetricRow["ids"] = {};
    const keys: MetricRow["keys"] = {};
    for (const d of dims) {
      ids[d] = (record[`${d}_id`] as string | null) ?? "";
      keys[d] = record[`${d}_label`] as string;
    }
    const bucket = (record.bucket as string | null) ?? undefined;
    const key = JSON.stringify([bucket, ...dims.map((d) => keys[d])]);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { bucket, keys, ids, totals: { ...ZERO } }));
    return g;
  };

  const dimSelect = (map: Record<string, { id: SQL; label: SQL }>) =>
    dims.map(
      (d) => sql`${map[d].id} as ${sql.raw(`${d}_id`)}, ${map[d].label} as ${sql.raw(`${d}_label`)}, `,
    );
  const groupByCount = (n: number) => sql.raw(Array.from({ length: n }, (_, i) => i + 1).join(", "));
  const grouping = groupByCount(dims.length * 2 + 1);

  // ── Energy ────────────────────────────────────────────────────────────────
  const { start, end } = instants(ctx, range);
  if (byState) {
    if (dayCount(range) > 93) throw new Error("Grouping by state is limited to 93 days.");
    const map = { ...ENERGY_DIMS, state: { id: sql`r.state`, label: sql`r.state` } };
    const day = sql`(r.ts at time zone ${ctx.timezone})::date`;
    const found = await rows(
      tx,
      sql`select ${sql.join(dimSelect(map), sql``)} ${bucketOf(q.grain, day)} as bucket,
            sum(r.kwh)::float8 as kwh, (count(*) * 15)::float8 as minutes
          from energy_readings r join machines m on m.id = r.machine_id ${MACHINE_JOINS}
          where r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz and ${machineFilters(filters)}
          group by ${grouping}`,
    );
    for (const f of found) {
      const g = group(f);
      g.totals.kwh += Number(f.kwh);
      const state = g.keys.state;
      if (state === "running") g.totals.runMin += Number(f.minutes);
      if (state === "idle") {
        g.totals.idleMin += Number(f.minutes);
        g.totals.idleKwh += Number(f.kwh);
      }
    }
    notes.push("Cost and production are not split by machine state.");
  } else if (hourly) {
    const local = sql`(h.hour at time zone ${ctx.timezone})`;
    const shiftName = sql`(case when extract(hour from ${local}) >= 6 and extract(hour from ${local}) < 14 then 'Shift A'
      when extract(hour from ${local}) >= 14 and extract(hour from ${local}) < 22 then 'Shift B' else 'Shift C' end)`;
    const map = { ...ENERGY_DIMS, shift: { id: shiftName, label: shiftName } };
    const shiftFilter = filters.shiftIds?.length
      ? sql`exists (select 1 from shifts s where s.id in ${inList(filters.shiftIds)} and s.plant_id = m.plant_id and s.name = ${shiftName})`
      : sql`true`;
    const bucket =
      q.grain === "hour"
        ? sql`to_char(${local}, 'YYYY-MM-DD HH24:00')`
        : bucketOf(q.grain, sql`${local}::date`);
    const found = await rows(
      tx,
      sql`select ${sql.join(dimSelect(map), sql``)} ${bucket} as bucket,
            m.plant_id::text as tariff_plant, extract(hour from ${local})::int as hod,
            sum(h.kwh)::float8 as kwh, sum(h.idle_kwh)::float8 as idle_kwh, sum(h.run_min)::float8 as run_min,
            sum(h.idle_min)::float8 as idle_min, sum(h.off_min)::float8 as off_min, sum(h.fault_min)::float8 as fault_min
          from energy_hourly h join machines m on m.id = h.machine_id ${MACHINE_JOINS}
          where h.hour >= ${start}::timestamptz and h.hour < ${end}::timestamptz
            and ${machineFilters(filters)} and ${shiftFilter}
          group by ${groupByCount(dims.length * 2 + 3)}`,
    );
    const tariffs = await rows<{ plant_id: string; rate: number; slabs: TodSlab[] }>(
      tx,
      sql`select plant_id::text as plant_id, energy_rate_inr_per_kwh::float8 as rate, tod_slabs as slabs
          from tariffs order by valid_from`,
    );
    const tariffOf = new Map(tariffs.map((t) => [t.plant_id, t]));
    for (const f of found) {
      const g = group(f);
      addEnergy(g.totals, f);
      const t = tariffOf.get(f.tariff_plant as string);
      if (t) {
        const slab = t.slabs.find((s) => inWindow(Number(f.hod) * 60, s));
        g.totals.costInr += Number(f.kwh) * t.rate * (slab?.multiplier ?? 1);
      }
    }
  } else {
    const found = await rows(
      tx,
      sql`select ${sql.join(dimSelect(ENERGY_DIMS), sql``)} ${bucketOf(q.grain, sql`d.day`)} as bucket,
            sum(d.kwh)::float8 as kwh, sum(d.idle_kwh)::float8 as idle_kwh, sum(d.run_min)::float8 as run_min,
            sum(d.idle_min)::float8 as idle_min, sum(d.off_min)::float8 as off_min,
            sum(d.fault_min)::float8 as fault_min, sum(d.cost_inr)::float8 as cost
          from energy_daily d join machines m on m.id = d.machine_id ${MACHINE_JOINS}
          where d.day between ${range.from} and ${range.to} and ${machineFilters(filters)}
          group by ${grouping}`,
    );
    for (const f of found) {
      const g = group(f);
      addEnergy(g.totals, f);
      g.totals.costInr += Number(f.cost);
    }
  }

  // ── Production ────────────────────────────────────────────────────────────
  const wantsUnits = q.metrics.some((m) => ["units_good", "kwh_per_unit", "reject_rate"].includes(m));
  if (wantsUnits && !byState) {
    if (q.grain === "hour")
      notes.push("Production is logged per shift, so hourly per-unit figures are not available.");
    else {
      const map = {
        ...ENERGY_DIMS,
        line: { id: sql`po.line_id::text`, label: sql`l.name` },
        shift: { id: sql`s.name`, label: sql`coalesce(s.name, 'Unassigned')` },
        product: { id: sql`po.product_code`, label: sql`po.product_code` },
      };
      const parts: SQL[] = [sql`po.day between ${range.from} and ${range.to}`];
      if (filters.plantIds?.length) parts.push(sql`l.plant_id in ${inList(filters.plantIds)}`);
      if (filters.lineIds?.length) parts.push(sql`po.line_id in ${inList(filters.lineIds)}`);
      if (filters.machineIds?.length) parts.push(sql`po.machine_id in ${inList(filters.machineIds)}`);
      if (filters.machineTypes?.length) parts.push(sql`m.type in ${inList(filters.machineTypes)}`);
      if (filters.shiftIds?.length) parts.push(sql`po.shift_id in ${inList(filters.shiftIds)}`);
      if (filters.productCodes?.length) parts.push(sql`po.product_code in ${inList(filters.productCodes)}`);
      const found = await rows(
        tx,
        sql`select ${sql.join(dimSelect(map), sql``)} ${bucketOf(q.grain, sql`po.day`)} as bucket,
              sum(po.units_good)::float8 as good, sum(po.units_rejected)::float8 as rejected
            from production_output po
            join lines l on l.id = po.line_id
            join plants p on p.id = l.plant_id
            left join machines m on m.id = po.machine_id
            left join shifts s on s.id = po.shift_id
            where ${sql.join(parts, sql` and `)}
            group by ${grouping}`,
      );
      for (const f of found) {
        const g = group(f);
        g.totals.unitsGood += Number(f.good);
        g.totals.unitsRejected += Number(f.rejected);
      }
    }
  }
  if (filters.productCodes?.length)
    notes.push("Product filter applies to production; energy covers all selected machines.");

  // ── Peaks: summed per interval first, so they are coincident ──────────────
  if (q.metrics.some((m) => ["peak_kw", "max_demand_kva", "load_factor"].includes(m))) {
    if (dims.some((d) => d === "shift" || d === "state"))
      notes.push("Peaks are not split by shift or state.");
    else {
      const day = sql`(r.ts at time zone ${ctx.timezone})::date`;
      const bucket =
        q.grain === "hour"
          ? sql`to_char(r.ts at time zone ${ctx.timezone}, 'YYYY-MM-DD HH24:00')`
          : bucketOf(q.grain, day);
      const n = dims.length * 2 + 1;
      const found = await rows(
        tx,
        sql`select ${sql.join(
          dims.map((d) => sql.raw(`${d}_id, ${d}_label, `)),
          sql``,
        )} bucket, max(kw)::float8 as peak_kw, max(kva)::float8 as kva
          from (
            select ${sql.join(dimSelect(ENERGY_DIMS), sql``)} ${bucket} as bucket, r.ts,
              sum(r.kw_max) as kw, sum(r.kva_max) as kva
            from energy_readings r join machines m on m.id = r.machine_id ${MACHINE_JOINS}
            where r.ts >= ${start}::timestamptz and r.ts < ${end}::timestamptz and ${machineFilters(filters)}
            group by ${groupByCount(n)}, r.ts
          ) t group by ${groupByCount(n)}`,
      );
      for (const f of found) {
        const g = group(f);
        g.totals.peakKw = Number(f.peak_kw);
        g.totals.maxDemandKva = Number(f.kva);
      }
    }
  }

  const out: MetricRow[] = [...groups.values()].map((g) => {
    g.totals.periodHours = bucketHours(q.grain, g.bucket, range, today(ctx));
    return {
      bucket: g.bucket,
      keys: g.keys,
      ids: g.ids,
      values: Object.fromEntries(q.metrics.map((m) => [m, computeMetric(m, g.totals, ctx.emissionFactor)])),
    };
  });

  const order = q.orderBy;
  out.sort((a, b) => {
    if (order) {
      const sign = (order.direction ?? "desc") === "desc" ? -1 : 1;
      const [x, y] = [a.values[order.metric], b.values[order.metric]];
      if (x == null || y == null) return x == null ? 1 : -1; // unmeasurable goes last
      return sign * (x - y);
    }
    return (a.bucket ?? "").localeCompare(b.bucket ?? "");
  });

  return { range, rows: q.limit ? out.slice(0, q.limit) : out, notes };
}

function addEnergy(t: Totals, f: Record<string, unknown>) {
  t.kwh += Number(f.kwh);
  t.idleKwh += Number(f.idle_kwh);
  t.runMin += Number(f.run_min);
  t.idleMin += Number(f.idle_min);
  t.offMin += Number(f.off_min);
  t.faultMin += Number(f.fault_min);
}

function bucketHours(
  grain: Grain | undefined,
  bucket: string | undefined,
  range: DateRange,
  todayDate: string,
) {
  if (grain === "hour") return 1;
  const end = minDate(range.to, todayDate);
  let r: DateRange = { from: range.from, to: end };
  if (grain && bucket) {
    const days = { hour: 1, day: 1, week: 7, month: 31, quarter: 92, year: 366 }[grain];
    let last = addDays(bucket, days - 1);
    // Calendar months, quarters and years end the day before the next one starts.
    if (grain === "month" || grain === "quarter") {
      last = addDays(`${addDays(bucket, days + 3).slice(0, 7)}-01`, -1);
    } else if (grain === "year") last = `${bucket.slice(0, 4)}-12-31`;
    r = { from: bucket > range.from ? bucket : range.from, to: minDate(last, end) };
  }
  return r.from > r.to ? 0 : dayCount(r) * 24;
}
