/** The model may use names or ids; both resolve against this org's catalogue only. */
import { z } from "zod";
import type { Catalog } from "@/lib/analytics/catalog";
import type { Filters } from "@/lib/analytics/context";
import { timeRangeSchema } from "@/lib/analytics/timeRanges";

export const timeRange = timeRangeSchema.describe(
  'Either {"preset": "this_month"} (also today, yesterday, this_week, last_week, last_month, this_quarter, this_year, last_year, same_month_last_year, or last_n_days with "n") or {"from": "YYYY-MM-DD", "to": "YYYY-MM-DD"}',
);

const names = z.array(z.string()).max(50).optional();
export const filtersSchema = z
  .object({
    plants: names,
    lines: names,
    machines: names,
    machineTypes: names,
    shifts: names.describe('e.g. "Shift A"'),
    productCodes: names,
  })
  .optional()
  .describe("Names or ids. Omit for everything.");

export function resolveName<T extends { id: string; name: string }>(
  list: T[],
  value: string,
  kind: string,
): T {
  const wanted = value.trim().toLowerCase();
  const exact = list.find((x) => x.id === value || x.name.toLowerCase() === wanted);
  const partial = list.filter((x) => x.name.toLowerCase().includes(wanted));
  if (exact) return exact;
  if (partial.length === 1) return partial[0];
  throw new Error(`Unknown ${kind} "${value}". Known: ${list.map((x) => x.name).join(", ")}`);
}

export function resolveFilters(catalog: Catalog, f: z.infer<typeof filtersSchema>): Filters {
  if (!f) return {};
  const ids = (list: { id: string; name: string }[], values: string[] | undefined, kind: string) =>
    values?.length ? values.map((v) => resolveName(list, v, kind).id) : undefined;
  return {
    plantIds: ids(catalog.plants, f.plants, "plant"),
    lineIds: ids(catalog.lines, f.lines, "line"),
    machineIds: ids(catalog.machines, f.machines, "machine"),
    machineTypes: f.machineTypes?.length ? f.machineTypes : undefined,
    shiftIds: f.shifts?.length
      ? f.shifts.flatMap((v) => {
          const found = catalog.shifts.filter(
            (s) => s.id === v || s.name.toLowerCase().endsWith(v.toLowerCase()),
          );
          if (!found.length) throw new Error(`Unknown shift "${v}".`);
          return found.map((s) => s.id);
        })
      : undefined,
    productCodes: f.productCodes?.length ? f.productCodes : undefined,
  };
}
