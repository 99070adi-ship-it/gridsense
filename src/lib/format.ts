/** ₹ with Indian digit grouping; energy in kWh/MWh (§10.2 rule 9). */
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const number = (digits: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits });

export type Format =
  "inr" | "energy" | "kwh" | "number" | "decimal" | "ratio" | "percent" | "kw" | "kva" | "text";

export function format(value: number | string | null | undefined, kind: Format = "number"): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string" && kind === "text") return value;
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  switch (kind) {
    case "inr":
      return inr.format(n);
    case "energy":
      return Math.abs(n) >= 100_000 ? `${number(1).format(n / 1000)} MWh` : `${number(0).format(n)} kWh`;
    case "kwh":
      return `${number(0).format(n)} kWh`;
    case "decimal":
      return number(3).format(n);
    case "ratio": // 0..1
      return `${number(1).format(n * 100)}%`;
    case "percent":
      return `${n > 0 ? "+" : ""}${number(1).format(n)}%`;
    case "kw":
      return `${number(0).format(n)} kW`;
    case "kva":
      return `${number(0).format(n)} kVA`;
    default:
      return number(1).format(n);
  }
}
