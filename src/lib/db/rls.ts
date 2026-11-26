import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "./client";

/**
 * Every tenant query goes through here (ARCHITECTURE.md §6).
 *
 * Setting app.org_id is not enough on its own: Neon's default role has BYPASSRLS, as
 * does a local superuser. We also drop to gridsense_app, which is subject to RLS.
 * Both settings are transaction-local, so pooled connections cannot leak them.
 *
 * `orgId` must come from the session, never from user or model input.
 */
export async function withOrg<T>(orgId: string, fn: (tx: Db) => Promise<T>, db: Db = getDb()): Promise<T> {
  const id = z.uuid().parse(orgId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${id}, true)`);
    await tx.execute(sql`set local role gridsense_app`);
    return fn(tx);
  });
}
