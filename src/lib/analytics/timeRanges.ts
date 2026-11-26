/**
 * Date ranges are calendar dates ('YYYY-MM-DD') in the org's timezone, inclusive at
 * both ends. Weeks start on Monday; years and quarters are calendar, not fiscal.
 */
import { z } from "zod";

export const isoDate = z.iso.date();

export const timeRangeSchema = z.union([
  z.object({
    preset: z.enum([
      "today",
      "yesterday",
      "this_week",
      "last_week",
      "this_month",
      "last_month",
      "this_quarter",
      "this_year",
      "last_year",
      "same_month_last_year",
    ]),
  }),
  z.object({ preset: z.literal("last_n_days"), n: z.number().int().min(1).max(1100) }),
  z.object({ from: isoDate, to: isoDate }).refine((r) => r.from <= r.to, "from must not be after to"),
]);

export type TimeRange = z.infer<typeof timeRangeSchema>;
export type DateRange = { from: string; to: string };

const DAY_MS = 86_400_000;
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ymd = (y: number, monthIndex: number, day: number) => fromMs(Date.UTC(y, monthIndex, day));

export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY_MS);
export const dayCount = (r: DateRange) => Math.round((toMs(r.to) - toMs(r.from)) / DAY_MS) + 1;
export const minDate = (a: string, b: string) => (a < b ? a : b);
/** 0 = Sunday. */
export const weekday = (d: string) => new Date(toMs(d)).getUTCDay();

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Wall-clock date and minutes-after-midnight of an instant in a timezone. */
export function zonedParts(instant: Date, timeZone: string): { date: string; minutes: number } {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** The instant at which a wall-clock time occurs in a timezone. */
export function zonedToUtc(date: string, minutes: number, timeZone: string): Date {
  const wanted = toMs(date) + minutes * 60_000;
  let guess = wanted;
  // Two passes settle the offset, including across a DST change.
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    guess += wanted - (toMs(p.date) + p.minutes * 60_000);
  }
  return new Date(guess);
}

export const todayIn = (timeZone: string, now = new Date()) => zonedParts(now, timeZone).date;

export function resolveTimeRange(range: TimeRange, timeZone: string, now = new Date()): DateRange {
  const parsed = timeRangeSchema.parse(range);
  if ("from" in parsed) return parsed;

  const today = todayIn(timeZone, now);
  const [y, m] = today.split("-").map(Number);
  const month = m - 1;
  const monday = addDays(today, -((weekday(today) + 6) % 7));

  switch (parsed.preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "this_week":
      return { from: monday, to: today };
    case "last_week":
      return { from: addDays(monday, -7), to: addDays(monday, -1) };
    case "this_month":
      return { from: ymd(y, month, 1), to: today };
    case "last_month":
      return { from: ymd(y, month - 1, 1), to: ymd(y, month, 0) };
    case "this_quarter":
      return { from: ymd(y, month - (month % 3), 1), to: today };
    case "this_year":
      return { from: ymd(y, 0, 1), to: today };
    case "last_year":
      return { from: ymd(y - 1, 0, 1), to: ymd(y - 1, 11, 31) };
    case "same_month_last_year":
      return { from: ymd(y - 1, month, 1), to: ymd(y - 1, month + 1, 0) };
    case "last_n_days":
      return { from: addDays(today, -(parsed.n - 1)), to: today };
  }
}
