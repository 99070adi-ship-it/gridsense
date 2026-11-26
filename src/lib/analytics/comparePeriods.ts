/**
 * Fair-window comparison (ARCHITECTURE.md §10.2 rule 4). `a` is the period under
 * examination, `b` the baseline: deltas are a − b.
 */
import { addDays, dayCount, minDate, type DateRange } from "./timeRanges";

export type AlignedPeriods = { a: DateRange; b: DateRange; aligned: boolean; note: string | null };

export function alignPeriods(
  a: DateRange,
  b: DateRange,
  today: string,
  alignToSameDays = true,
): AlignedPeriods {
  const unchanged = { a, b, aligned: false };
  const lastComplete = addDays(today, -1);
  const incomplete = a.to > lastComplete || b.to > lastComplete;

  if (!alignToSameDays || !incomplete) {
    const [na, nb] = [dayCount(a), dayCount(b)];
    return { ...unchanged, note: na === nb ? null : `Periods differ in length: ${na} days vs ${nb} days.` };
  }

  const completeDays = (r: DateRange) =>
    r.from > lastComplete ? 0 : dayCount({ from: r.from, to: minDate(r.to, lastComplete) });
  const days = Math.min(completeDays(a), completeDays(b));

  if (days === 0) {
    return {
      ...unchanged,
      note: "No complete day yet; figures include a partial day and are not like-for-like.",
    };
  }
  const trim = (r: DateRange): DateRange => ({ from: r.from, to: addDays(r.from, days - 1) });
  return {
    a: trim(a),
    b: trim(b),
    aligned: true,
    note: `Compared the first ${days} complete day${days === 1 ? "" : "s"} of each period.`,
  };
}

export type Delta = { a: number | null; b: number | null; absolute: number | null; percent: number | null };

export function delta(a: number | null, b: number | null): Delta {
  const absolute = a === null || b === null ? null : a - b;
  const percent = absolute === null || !b ? null : (absolute / Math.abs(b)) * 100;
  return { a, b, absolute, percent };
}

export function compareMetrics<K extends string>(
  a: Record<K, number | null>,
  b: Record<K, number | null>,
): Record<K, Delta> {
  return Object.fromEntries((Object.keys(a) as K[]).map((k) => [k, delta(a[k], b[k])])) as Record<K, Delta>;
}
