/** Cross-tenant isolation at the database layer (§12). Runs real RLS in PGlite. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPglite, type DbHandle } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import { ORG_ID, seedId } from "../scripts/seed/factory";
import { seed } from "../scripts/seed/seed";

const OTHER = seedId("other-org");
let handle: DbHandle;

const rows = async (result: Promise<unknown>) => ((await result) as { rows: Record<string, unknown>[] }).rows;
/** The error text including Drizzle's wrapped cause. */
const failure = (p: Promise<unknown>) =>
  p.then(
    () => "did not fail",
    (e: Error & { cause?: Error }) => `${e.message} ${e.cause?.message}`,
  );

beforeAll(async () => {
  handle = createPglite();
  const { db } = handle;
  await runMigrations(db, false);
  await seed(db, { now: new Date("2026-11-26T06:00:00Z"), from: "2026-11-23" });
  await db.insert(s.organizations).values({ id: OTHER, name: "Other Co" });
  await db.insert(s.plants).values({ id: seedId("other-plant"), orgId: OTHER, name: "Other plant" });
});
afterAll(() => handle.close());

describe("tenant isolation", () => {
  it("shows each org only its own rows", async () => {
    const mine = await withOrg(ORG_ID, (tx) => tx.select().from(s.plants), handle.db);
    const theirs = await withOrg(OTHER, (tx) => tx.select().from(s.plants), handle.db);
    expect(mine).toHaveLength(2);
    expect(theirs.map((p) => p.name)).toEqual(["Other plant"]);
    expect(await withOrg(OTHER, (tx) => tx.select().from(s.energyDaily), handle.db)).toEqual([]);
    expect(await withOrg(OTHER, (tx) => tx.select().from(s.users), handle.db)).toEqual([]);
    expect(await withOrg(OTHER, (tx) => tx.select().from(s.organizations), handle.db)).toHaveLength(1);
  });

  it("refuses writes into another org", async () => {
    const insert = withOrg(
      OTHER,
      (tx) => tx.insert(s.plants).values({ orgId: ORG_ID, name: "intruder" }),
      handle.db,
    );
    expect(await failure(insert)).toMatch(/row-level security/);
  });

  it("refuses a reading that points at another org's machine", async () => {
    const insert = withOrg(
      OTHER,
      (tx) =>
        tx.insert(s.energyReadings).values({
          orgId: OTHER,
          machineId: seedId("machine:comp3"),
          ts: new Date(0),
          kwh: 1,
          state: "running",
        }),
      handle.db,
    );
    expect(await failure(insert)).toMatch(/foreign key/);
  });

  it("returns nothing when no org is set, and does not leak the setting", async () => {
    await withOrg(ORG_ID, (tx) => tx.select().from(s.plants), handle.db);
    const out = await handle.db.transaction(async (tx) => {
      await tx.execute(sql`set local role gridsense_app`);
      return tx.select().from(s.plants);
    });
    expect(out).toEqual([]);
  });

  it("limits the read-only role to org-filtered views", async () => {
    const asReadonly = (orgId: string, query: string) =>
      handle.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
        await tx.execute(sql`set local role gridsense_readonly`);
        return rows(tx.execute(sql.raw(query)));
      });
    expect((await asReadonly(ORG_ID, "select * from v_machines")).length).toBe(24);
    expect(await asReadonly(OTHER, "select * from v_machines")).toEqual([]);
    expect(await failure(asReadonly(ORG_ID, "select * from machines"))).toMatch(/permission denied/);
    expect(await failure(asReadonly(ORG_ID, "delete from v_energy_daily"))).toMatch(/permission denied/);
  });

  it("rejects an org id that is not a UUID", async () => {
    await expect(withOrg("x' or 1=1", async () => 1, handle.db)).rejects.toThrow();
  });
});
