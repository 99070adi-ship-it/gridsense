import type { Db } from "@/lib/db/client";
import { alignPeriods, delta, type Delta } from "./comparePeriods";
import { resolve, today, type Ctx, type Filters } from "./context";
import type { Metric } from "./metrics";
import { queryMetrics, type Dimension, type MetricRow } from "./queryBuilder";
import type { TimeRange } from "./timeRanges";

export type CompareQuery = {
  metrics: Metric[];
  periodA: TimeRange;
  periodB: TimeRange;
  groupBy?: Dimension[];
  filters?: Filters;
  alignToSameDays?: boolean;
};

export type CompareRow = {
  keys: MetricRow["keys"];
  ids: MetricRow["ids"];
  metrics: Partial<Record<Metric, Delta>>;
};

export async function comparePeriodsData(tx: Db, ctx: Ctx, q: CompareQuery) {
  const aligned = alignPeriods(
    resolve(ctx, q.periodA),
    resolve(ctx, q.periodB),
    today(ctx),
    q.alignToSameDays ?? true,
  );
  // Energy comparisons always carry the per-unit figure too (§10.2 rule 3).
  const metrics: Metric[] = q.metrics.includes("kwh")
    ? [...new Set([...q.metrics, "kwh_per_unit" as const])]
    : q.metrics;
  const common = { metrics, groupBy: q.groupBy, filters: q.filters };
  const a = await queryMetrics(tx, ctx, { ...common, range: aligned.a });
  const b = await queryMetrics(tx, ctx, { ...common, range: aligned.b });

  const keyOf = (r: MetricRow) => JSON.stringify(r.keys);
  const left = new Map(a.rows.map((r) => [keyOf(r), r]));
  const right = new Map(b.rows.map((r) => [keyOf(r), r]));
  const out: CompareRow[] = [...new Set([...left.keys(), ...right.keys()])].map((k) => {
    const [x, y] = [left.get(k), right.get(k)];
    return {
      keys: (x ?? y)!.keys,
      ids: (x ?? y)!.ids,
      metrics: Object.fromEntries(metrics.map((m) => [m, delta(x?.values[m] ?? null, y?.values[m] ?? null)])),
    };
  });

  return {
    periodA: aligned.a,
    periodB: aligned.b,
    aligned: aligned.aligned,
    rows: out,
    notes: [...new Set([...(aligned.note ? [aligned.note] : []), ...a.notes, ...b.notes])],
  };
}
