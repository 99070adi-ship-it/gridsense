import { createDb } from "../src/lib/db/client";
import { runMigrations } from "../src/lib/db/migrate";

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  const handle = createDb(url);
  await runMigrations(handle.db, Boolean(url));
  await handle.close();
  console.log(`Migrations applied to ${url ? "Postgres" : "local PGlite"}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
