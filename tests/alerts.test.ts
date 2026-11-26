import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { evaluateAlerts } from "@/lib/alerts/rules";
import { rows, type Ctx } from "@/lib/analytics/context";
import { createPglite, type DbHandle } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { withOrg } from "@/lib/db/rls";
import { recostPlant } from "@/lib/tariffs/recost";
import { ORG_ID, sampleTariff, seedId } from "../scripts/seed/factory";
import { seed } from "../scripts/seed/seed";

const NOW = new Date("2026-11-26T06:00:00Z");
const ctx: Ctx = { orgId: ORG_ID, timezone: "Asia/Kolkata", emissionFactor: 0.71, now: NOW };
let handle: DbHandle;

beforeAll(async () => {
  handle = createPglite();
  await runMigrations(handle.db, false);
  await seed(handle.db, { now: NOW, from: "2026-07-01" });
  await handle.db.execute(sql`delete from alerts`);
}, 300_000);
afterAll(() => handle.close());

describe("alert rules", () => {
  it("raises the planted problems once", async () => {
    const run = () => withOrg(ORG_ID, (tx) => evaluateAlerts(tx, ctx), handle.db);
    expect(await run()).toBeGreaterThan(0);
    const found = await withOrg(
      ORG_ID,
      (tx) => rows<{ rule: string; message: string }>(tx, sql`select rule, message from alerts`),
      handle.db,
    );
    const of = (rule: string) =>
      found
        .filter((f) => f.rule === rule)
        .map((f) => f.message)
        .join(" ");
    expect(of("idle_outside_shift")).toContain("Compressor 3");
    expect(of("power_vs_baseline")).toContain("CNC-07");
    expect(of("demand_near_contract")).toContain("Pune");
    expect(of("low_power_factor")).toContain("Cooling Tower Pump");
    expect(of("running_without_output")).toBe("");
    expect(await run()).toBe(0);
  });
});

describe("recost", () => {
  it("matches the interval-level calculation, then follows a rate change", async () => {
    const total = async () =>
      (
        await withOrg(
          ORG_ID,
          (tx) =>
            rows<{ c: number }>(
              tx,
              sql`select sum(cost_inr)::float8 as c from energy_daily d join machines m on m.id = d.machine_id where m.plant_id = ${seedId("plant:pune")}::uuid`,
            ),
          handle.db,
        )
      )[0].c;
    const before = await total();
    const t = sampleTariff(1500);
    const recost = (rate: number) =>
      withOrg(
        ORG_ID,
        (tx) => recostPlant(tx, seedId("plant:pune"), rate, t.todSlabs, ctx.timezone),
        handle.db,
      );
    await recost(t.energyRate);
    expect((await total()) / before).toBeCloseTo(1, 5);
    await recost(t.energyRate * 2);
    expect((await total()) / before).toBeCloseTo(2, 5);
  });
});
