/** Derived metrics (ARCHITECTURE.md §5). Defined once, shared by the UI and the AI. */

export type Totals = {
  kwh: number;
  costInr: number;
  idleKwh: number;
  runMin: number;
  idleMin: number;
  offMin: number;
  faultMin: number;
  /** For more than one machine this must be the coincident peak, not the largest single machine's. */
  peakKw: number;
  maxDemandKva: number;
  /** Wall-clock hours covered by the data, for average load. */
  periodHours: number;
  unitsGood: number;
  unitsRejected: number;
};

export const DEFAULT_EMISSION_FACTOR = 0.71; // kg CO2 per kWh, editable per org

/** null means "not measurable", which must not be shown as zero. */
export const ratio = (n: number, d: number) => (d > 0 ? n / d : null);

export const METRICS = {
  kwh: (t: Totals) => t.kwh,
  cost_inr: (t: Totals) => t.costInr,
  kwh_per_unit: (t: Totals) => ratio(t.kwh, t.unitsGood),
  idle_kwh: (t: Totals) => t.idleKwh,
  idle_share: (t: Totals) => ratio(t.idleKwh, t.kwh),
  run_hours: (t: Totals) => t.runMin / 60,
  idle_hours: (t: Totals) => t.idleMin / 60,
  utilisation: (t: Totals) => ratio(t.runMin, t.runMin + t.idleMin + t.offMin),
  peak_kw: (t: Totals) => t.peakKw,
  max_demand_kva: (t: Totals) => t.maxDemandKva,
  load_factor: (t: Totals) => ratio(ratio(t.kwh, t.periodHours) ?? 0, t.peakKw),
  units_good: (t: Totals) => t.unitsGood,
  reject_rate: (t: Totals) => ratio(t.unitsRejected, t.unitsGood + t.unitsRejected),
} satisfies Record<string, (t: Totals) => number | null>;

export type Metric = keyof typeof METRICS | "co2_kg";

export function computeMetric(metric: Metric, t: Totals, emissionFactor = DEFAULT_EMISSION_FACTOR) {
  return metric === "co2_kg" ? t.kwh * emissionFactor : METRICS[metric](t);
}
