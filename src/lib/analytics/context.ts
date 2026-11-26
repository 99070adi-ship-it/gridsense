import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { addDays, resolveTimeRange, todayIn, zonedToUtc, type DateRange, type TimeRange } from "./timeRanges";

/** Everything the analytics functions know about the caller. Built from the session. */
export type Ctx = { orgId: string; timezone: string; emissionFactor: number; now?: Date };

/** postgres-js returns an array, PGlite returns { rows }. */
export async function rows<T = Record<string, unknown>>(tx: Db, query: SQL): Promise<T[]> {
  const result = (await tx.execute(query)) as unknown;
  return (Array.isArray(result) ? result : (result as { rows: T[] }).rows) as T[];
}

export const inList = (values: readonly string[]) =>
  sql`(${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )})`;

export const now = (ctx: Ctx) => ctx.now ?? new Date();
export const today = (ctx: Ctx) => todayIn(ctx.timezone, now(ctx));
export const resolve = (ctx: Ctx, range: TimeRange): DateRange =>
  resolveTimeRange(range, ctx.timezone, now(ctx));

/** UTC bounds [start, end) of an inclusive local date range. */
export const instants = (ctx: Ctx, r: DateRange) => ({
  start: zonedToUtc(r.from, 0, ctx.timezone).toISOString(),
  end: zonedToUtc(addDays(r.to, 1), 0, ctx.timezone).toISOString(),
});

export type Filters = {
  plantIds?: string[];
  lineIds?: string[];
  machineIds?: string[];
  machineTypes?: string[];
  shiftIds?: string[];
  productCodes?: string[];
};

/** WHERE fragments on a `machines m` join. */
export function machineFilters(f: Filters = {}): SQL {
  const parts: SQL[] = [sql`true`];
  if (f.plantIds?.length) parts.push(sql`m.plant_id in ${inList(f.plantIds)}`);
  if (f.lineIds?.length) parts.push(sql`m.line_id in ${inList(f.lineIds)}`);
  if (f.machineIds?.length) parts.push(sql`m.id in ${inList(f.machineIds)}`);
  if (f.machineTypes?.length) parts.push(sql`m.type in ${inList(f.machineTypes)}`);
  return sql.join(parts, sql` and `);
}
