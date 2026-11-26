/** The analytics service must surface every planted story: M4's acceptance answers come from here. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findAnomalies } from "@/lib/analytics/anomalies";
import { getCatalog } from "@/lib/analytics/catalog";
import { comparePeriodsData } from "@/lib/analytics/compare";
import type { Ctx } from "@/lib/analytics/context";
import { costBreakdown, simulateSavings } from "@/lib/analytics/cost";
import { queryCrm } from "@/lib/analytics/crm";
import { queryMetrics } from "@/lib/analytics/queryBuilder";
import { createPglite, type Db, type DbHandle } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { withOrg } from "@/lib/db/rls";
import { ORG_ID, seedId } from "../scripts/seed/factory";
import { seed } from "../scripts/seed/seed";

const NOW = new Date("2026-11-26T06:00:00Z");
const ctx: Ctx = { orgId: ORG_ID, timezone: "Asia/Kolkata", emissionFactor: 0.71, now: NOW };
let handle: DbHandle;
const run = <T>(fn: (tx: Db) => Promise<T>) => withOrg(ORG_ID, fn, handle.db);

beforeAll(async () => {
  handle = createPglite();
  await runMigrations(handle.db, false);
  await seed(handle.db, { now: NOW, from: "2025-11-01" });
}, 400_000);
afterAll(() => handle.close());

describe("analytics service", () => {
  it("lists the catalogue", async () => {
    const c = await run((tx) => getCatalog(tx, ctx));
    expect(c.machines).toHaveLength(24);
    expect(c.today).toBe("2026-11-26");
  });

  it("compares this month with last year over the same days, with kWh per unit", async () => {
    const out = await run((tx) =>
      comparePeriodsData(tx, ctx, {
        metrics: ["kwh"],
        periodA: { preset: "this_month" },
        periodB: { preset: "same_month_last_year" },
        groupBy: ["line"],
      }),
    );
    expect(out.periodA).toEqual({ from: "2026-11-01", to: "2026-11-25" });
    expect(out.periodB).toEqual({ from: "2025-11-01", to: "2025-11-25" });
    const line2 = out.rows.find((r) => r.keys.line?.startsWith("Line 2"))!;
    expect(line2.metrics.kwh_per_unit!.percent!).toBeLessThan(-7);
  });

  it("agrees between daily and hourly paths", async () => {
    const range = { from: "2026-11-02", to: "2026-11-08" };
    const daily = await run((tx) =>
      queryMetrics(tx, ctx, { metrics: ["kwh", "cost_inr", "units_good"], range }),
    );
    const shifts = await run((tx) =>
      queryMetrics(tx, ctx, { metrics: ["kwh", "cost_inr"], range, groupBy: ["shift"] }),
    );
    const total = (key: "kwh" | "cost_inr") => shifts.rows.reduce((a, r) => a + r.values[key]!, 0);
    expect(total("kwh")).toBeCloseTo(daily.rows[0].values.kwh!, 0);
    expect(total("cost_inr") / daily.rows[0].values.cost_inr!).toBeCloseTo(1, 3);
    expect(daily.rows[0].values.units_good).toBeGreaterThan(0);
  });

  it("groups by every dimension and grain without SQL errors", async () => {
    const range = { from: "2026-11-02", to: "2026-11-03" };
    for (const dim of ["plant", "line", "machine", "machine_type", "shift", "product", "state"] as const) {
      const out = await run((tx) =>
        queryMetrics(tx, ctx, {
          metrics: ["kwh", "kwh_per_unit", "peak_kw"],
          range,
          groupBy: [dim],
          grain: "day",
        }),
      );
      expect(out.rows.length, dim).toBeGreaterThan(0);
    }
    for (const grain of ["hour", "week", "month", "quarter", "year"] as const) {
      const out = await run((tx) =>
        queryMetrics(tx, ctx, { metrics: ["kwh", "load_factor", "max_demand_kva"], range, grain }),
      );
      expect(out.rows[0].values.load_factor!, grain).toBeLessThanOrEqual(1);
    }
  });

  it("finds Compressor 3 idling on Sundays", async () => {
    const out = await run((tx) =>
      findAnomalies(tx, ctx, { kind: "idle", range: { preset: "last_n_days", n: 60 } }),
    );
    const first = out.findings[0] as { machine: string; sundayShare: number };
    expect(first.machine).toBe("Compressor 3");
  });

  it("finds CNC-07 drawing more than its baseline", async () => {
    const out = await run((tx) =>
      findAnomalies(tx, ctx, { kind: "power_vs_baseline", range: { preset: "last_n_days", n: 14 } }),
    );
    const [first] = out.findings as { machine: string; deviationPct: number }[];
    expect(first.machine).toBe("CNC-07");
    expect(first.deviationPct).toBeGreaterThan(15);
  });

  it("explains the demand spike", async () => {
    const out = await run((tx) =>
      findAnomalies(tx, ctx, { kind: "demand_peak", range: { preset: "this_month" } }),
    );
    const [peak] = out.findings as { localTime: string; contributors: { machine: string }[] }[];
    expect(peak.localTime).toBe("2026-11-24 14:00");
    expect(peak.contributors.map((c) => c.machine)).toContain("Induction Furnace");
  });

  it("prices moving the furnace out of peak hours", async () => {
    const out = await run((tx) =>
      simulateSavings(tx, ctx, {
        range: { preset: "last_month" },
        scenario: {
          type: "shift_load",
          machineIds: [seedId("machine:furnace")],
          fromWindow: { from: "18:00", to: "22:00" },
          toWindow: { from: "22:00", to: "02:00" },
        },
      }),
    );
    expect(out.savingInr).toBeGreaterThan(20_000);
  });

  it("covers the other scenarios, cost breakdown and CRM", async () => {
    const range = { preset: "last_month" } as const;
    const idle = await run((tx) =>
      simulateSavings(tx, ctx, { range, scenario: { type: "cut_idle", percent: 50 } }),
    );
    expect(idle.savingInr).toBeGreaterThan(0);
    const pf = await run((tx) =>
      simulateSavings(tx, ctx, { range, scenario: { type: "fix_power_factor", targetPf: 0.98 } }),
    );
    expect(pf.savingInr).toBeGreaterThanOrEqual(0);
    const bill = await run((tx) => costBreakdown(tx, ctx, { range }));
    expect(bill.lines).toHaveLength(2);
    const crm = await run((tx) => queryCrm(tx, ctx, { groupBy: "industry" }));
    expect(crm.rows.length).toBeGreaterThan(1);
  });

  it("returns nothing to another organisation", async () => {
    const other = seedId("nobody");
    const out = await withOrg(
      other,
      (tx) =>
        queryMetrics(tx, { ...ctx, orgId: other }, { metrics: ["kwh"], range: { preset: "this_month" } }),
      handle.db,
    );
    expect(out.rows).toEqual([]);
  });
});
