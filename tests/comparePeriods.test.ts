import { describe, expect, it } from "vitest";
import { alignPeriods, delta } from "@/lib/analytics/comparePeriods";

describe("alignPeriods", () => {
  it("compares complete days only when the current month is running", () => {
    const out = alignPeriods(
      { from: "2026-11-01", to: "2026-11-26" },
      { from: "2025-11-01", to: "2025-11-30" },
      "2026-11-26",
    );
    expect(out.a).toEqual({ from: "2026-11-01", to: "2026-11-25" });
    expect(out.b).toEqual({ from: "2025-11-01", to: "2025-11-25" });
    expect(out.aligned).toBe(true);
  });
  it("trims both sides when the earlier February is shorter", () => {
    const out = alignPeriods(
      { from: "2028-02-01", to: "2028-02-29" },
      { from: "2027-02-01", to: "2027-02-28" },
      "2028-02-29",
    );
    expect(out.a.to).toBe("2028-02-28");
    expect(out.b.to).toBe("2027-02-28");
  });
  it("leaves complete periods alone but flags unequal lengths", () => {
    const out = alignPeriods(
      { from: "2028-02-01", to: "2028-02-29" },
      { from: "2027-02-01", to: "2027-02-28" },
      "2028-06-01",
    );
    expect(out.aligned).toBe(false);
    expect(out.note).toContain("29 days vs 28");
  });
  it("says so when there is no complete day yet", () => {
    const out = alignPeriods(
      { from: "2026-11-01", to: "2026-11-01" },
      { from: "2026-10-01", to: "2026-10-31" },
      "2026-11-01",
    );
    expect(out.aligned).toBe(false);
    expect(out.note).toContain("partial");
  });
  it("can be turned off", () => {
    const a = { from: "2026-11-01", to: "2026-11-26" };
    expect(alignPeriods(a, { from: "2025-11-01", to: "2025-11-30" }, "2026-11-26", false).a).toEqual(a);
  });
});

describe("delta", () => {
  it("returns null rather than inventing a percentage", () => {
    expect(delta(90, 100)).toMatchObject({ absolute: -10, percent: -10 });
    expect(delta(5, 0).percent).toBeNull();
    expect(delta(null, 3).absolute).toBeNull();
  });
});
