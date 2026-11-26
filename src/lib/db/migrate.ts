import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import type { Db } from "./client";

export async function runMigrations(db: Db, isPostgres: boolean) {
  const config = { migrationsFolder: "drizzle" };
  if (isPostgres) await migratePostgres(db as never, config);
  else await migratePglite(db as never, config);
}
