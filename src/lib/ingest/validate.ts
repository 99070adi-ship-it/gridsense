/** Value coercion. Indian conventions: DD/MM/YYYY dates and lakh-style digit grouping. */
import type { DatasetColumn } from "@/lib/db/schema";
import type { RawRow } from "./parsers";

export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const cleaned = v.replace(/[,₹\s]/g, "");
  return /^-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/.test(cleaned) ? Number(cleaned) : null;
}

export type LocalDateTime = { date: string; minutes: number; instant?: Date };

/** Zone-less values are wall-clock time in the org's timezone. */
export function toDateTime(v: unknown): LocalDateTime | null {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    // SheetJS gives spreadsheet wall-clock time as a Date in the server's zone.
    const minutes = v.getHours() * 60 + v.getMinutes() + Math.round(v.getSeconds() / 60);
    const pad = (n: number) => String(n).padStart(2, "0");
    return { date: `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`, minutes };
  }
  if (typeof v !== "string") return null;
  const s = v.trim();
  const iso = s.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/,
  );
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/);
  if (!iso && !dmy) return null;
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : [dmy![3], dmy![2], dmy![1]];
  const date = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const check = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== date) return null;
  const hour = Number((iso ? iso[4] : dmy![4]) ?? 0);
  const minute = Number((iso ? iso[5] : dmy![5]) ?? 0);
  if (hour > 23 || minute > 59) return null;
  const instant = iso?.[6] ? new Date(s.replace(" ", "T")) : undefined;
  return { date, minutes: hour * 60 + minute, instant };
}

const BOOL = /^(true|false|yes|no)$/i;

export function inferColumns(rows: RawRow[]): DatasetColumn[] {
  const names = [...new Set(rows.slice(0, 200).flatMap((r) => Object.keys(r)))];
  return names.map((name) => {
    const values = rows
      .slice(0, 500)
      .map((r) => r[name])
      .filter((v) => v !== null && v !== undefined && v !== "");
    const all = (test: (v: unknown) => boolean) => values.length > 0 && values.every(test);
    const type = all((v) => typeof v === "boolean" || (typeof v === "string" && BOOL.test(v)))
      ? "bool"
      : all((v) => toNumber(v) !== null)
        ? "number"
        : all((v) => toDateTime(v) !== null)
          ? "date"
          : "text";
    return { name, type, sample: values.slice(0, 5).map((v) => (v instanceof Date ? v.toISOString() : v)) };
  });
}

/** Stored form: dates as local ISO strings, numbers as numbers, objects flattened to JSON text. */
export function normaliseRow(row: RawRow, columns: DatasetColumn[]): RawRow {
  return Object.fromEntries(
    columns.map(({ name, type }) => {
      const v = row[name];
      if (v === undefined || v === null || v === "") return [name, null];
      if (type === "number") return [name, toNumber(v)];
      if (type === "date") {
        const d = toDateTime(v)!;
        if (d.instant) return [name, String(v)];
        const time = d.minutes
          ? ` ${String(Math.floor(d.minutes / 60)).padStart(2, "0")}:${String(d.minutes % 60).padStart(2, "0")}`
          : "";
        return [name, `${d.date}${time}`];
      }
      return [name, typeof v === "object" ? JSON.stringify(v) : String(v)];
    }),
  );
}
