import { describe, expect, it } from "vitest";
import { resolveTimeRange, zonedParts, zonedToUtc } from "@/lib/analytics/timeRanges";

const tz = "Asia/Kolkata";
const now = new Date("2026-11-26T06:00:00Z"); // Thursday
const r = (preset: string, at = now) => resolveTimeRange({ preset } as never, tz, at);

describe("resolveTimeRange", () => {
  it("resolves presets", () => {
    expect(r("this_week")).toEqual({ from: "2026-11-23", to: "2026-11-26" });
    expect(r("last_week")).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(r("this_month")).toEqual({ from: "2026-11-01", to: "2026-11-26" });
    expect(r("last_month")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(r("this_quarter")).toEqual({ from: "2026-10-01", to: "2026-11-26" });
    expect(r("same_month_last_year")).toEqual({ from: "2025-11-01", to: "2025-11-30" });
    expect(resolveTimeRange({ preset: "last_n_days", n: 7 }, tz, now)).toEqual({
      from: "2026-11-20",
      to: "2026-11-26",
    });
  });
  it("uses the org's calendar day, not UTC", () => {
    expect(r("today", new Date("2026-12-31T19:00:00Z")).from).toBe("2027-01-01");
  });
  it("handles year boundaries and leap years", () => {
    expect(r("last_month", new Date("2027-01-10T06:00:00Z"))).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(r("same_month_last_year", new Date("2029-02-10T06:00:00Z"))).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
  });
  it("rejects reversed and impossible dates", () => {
    expect(() => resolveTimeRange({ from: "2026-02-02", to: "2026-02-01" }, tz)).toThrow();
    expect(() => resolveTimeRange({ from: "2027-02-29", to: "2027-03-01" }, tz)).toThrow();
  });
  it("converts wall-clock time both ways, including DST zones", () => {
    expect(zonedToUtc("2026-11-26", 0, tz).toISOString()).toBe("2026-11-25T18:30:00.000Z");
    const t = zonedToUtc("2026-03-29", 12 * 60, "Europe/London");
    expect(zonedParts(t, "Europe/London")).toEqual({ date: "2026-03-29", minutes: 720 });
  });
});
