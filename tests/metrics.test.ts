import { describe, expect, it } from "vitest";
import { computeMetric, type Totals } from "@/lib/analytics/metrics";

const t: Totals = {
  kwh: 1000,
  costInr: 8500,
  idleKwh: 100,
  runMin: 600,
  idleMin: 200,
  offMin: 200,
  faultMin: 440,
  peakKw: 100,
  maxDemandKva: 110,
  periodHours: 24,
  unitsGood: 500,
  unitsRejected: 10,
};

describe("metrics", () => {
  it("follows the §5 definitions", () => {
    expect(computeMetric("kwh_per_unit", t)).toBe(2);
    expect(computeMetric("idle_share", t)).toBe(0.1);
    expect(computeMetric("utilisation", t)).toBe(0.6);
    expect(computeMetric("load_factor", t)).toBeCloseTo(1000 / 24 / 100);
    expect(computeMetric("reject_rate", t)).toBeCloseTo(10 / 510);
    expect(computeMetric("co2_kg", t)).toBeCloseTo(710);
  });
  it("is null, not zero, when there is no output", () => {
    expect(computeMetric("kwh_per_unit", { ...t, unitsGood: 0 })).toBeNull();
  });
});
