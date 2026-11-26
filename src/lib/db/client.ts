/**
 * Postgres (Neon) when DATABASE_URL is set; otherwise an embedded PGlite database in
 * ./.pglite so the project runs locally with no server. PGlite is refused on Vercel.
 */
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type DbHandle = { db: Db; close: () => Promise<void> };

export function createPglite(dataDir?: string): DbHandle {
  const client = new PGlite(dataDir);
  return { db: drizzlePglite(client, { schema }), close: () => client.close() };
}

export function createDb(url = process.env.DATABASE_URL): DbHandle {
  if (url) {
    // prepare:false is required behind Neon's pooled (PgBouncer) endpoint.
    const client = postgres(url, { prepare: false, onnotice: () => {} });
    return { db: drizzlePostgres(client, { schema }), close: () => client.end() };
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is required on Vercel");
  return createPglite(process.env.PGLITE_DIR ?? ".pglite");
}

const globalForDb = globalThis as unknown as { gridsenseDb?: DbHandle };

export function getDb(): Db {
  globalForDb.gridsenseDb ??= createDb();
  return globalForDb.gridsenseDb.db;
}
