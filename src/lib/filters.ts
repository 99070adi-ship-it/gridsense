/** Global filters live in the URL so views can be shared (§11). */
import {
  addDays,
  dayCount,
  resolveTimeRange,
  type DateRange,
  type TimeRange,
} from "@/lib/analytics/timeRanges";

export const RANGE_PRESETS = {
  this_month: "This month",
  last_month: "Last month",
  last_7: "Last 7 days",
  last_30: "Last 30 days",
  this_quarter: "This quarter",
  this_year: "This year",
  custom: "Custom",
} as const;

export type SearchParams = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidParam = (v: string | string[] | undefined) => (UUID.test(one(v) ?? "") ? one(v) : undefined);

function shiftYears(date: string, years: number) {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y + years, m, 0)).getUTCDate(); // 29 Feb → 28 Feb
  return `${y + years}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The same dates a month earlier for month-to-date, otherwise the block just before. */
export function previousRange(r: DateRange): DateRange {
  if (r.from.endsWith("-01") && r.from.slice(0, 7) === r.to.slice(0, 7)) {
    const from = `${addDays(r.from, -1).slice(0, 7)}-01`;
    const monthEnd = addDays(r.from, -1);
    const wholeMonth = addDays(r.to, 1).endsWith("-01");
    const to = addDays(from, dayCount(r) - 1);
    return { from, to: wholeMonth || to > monthEnd ? monthEnd : to };
  }
  return { from: addDays(r.from, -dayCount(r)), to: addDays(r.from, -1) };
}

export const yearAgo = (r: DateRange): DateRange => ({
  from: shiftYears(r.from, -1),
  to: shiftYears(r.to, -1),
});

export function parseFilters(params: SearchParams, timeZone: string, now = new Date()) {
  const preset = (one(params.range) ?? "this_month") as keyof typeof RANGE_PRESETS;
  const from = one(params.from);
  const to = one(params.to);
  let range: TimeRange = { preset: "this_month" };
  if (preset === "custom" && from && to && DATE.test(from) && DATE.test(to) && from <= to)
    range = { from, to };
  else if (preset === "last_7") range = { preset: "last_n_days", n: 7 };
  else if (preset === "last_30") range = { preset: "last_n_days", n: 30 };
  else if (preset === "last_month" || preset === "this_quarter" || preset === "this_year") range = { preset };

  const resolved = resolveTimeRange(range, timeZone, now);
  // Compare complete days: today is still filling up.
  const yesterday = addDays(resolveTimeRange({ preset: "today" }, timeZone, now).from, -1);
  const current = {
    from: resolved.from,
    to: resolved.to > yesterday && yesterday >= resolved.from ? yesterday : resolved.to,
  };

  const plantId = uuidParam(params.plant);
  const lineId = uuidParam(params.line);
  const compare = one(params.compare) === "yoy" ? "yoy" : "prev";
  return {
    preset: preset in RANGE_PRESETS ? preset : "this_month",
    compare,
    plantId,
    lineId,
    current,
    previous: previousRange(current),
    lastYear: yearAgo(current),
    filters: { plantIds: plantId ? [plantId] : undefined, lineIds: lineId ? [lineId] : undefined },
  } as const;
}
export type PageFilters = ReturnType<typeof parseFilters>;
