import { createDb } from "../src/lib/db/client";
import { runMigrations } from "../src/lib/db/migrate";
import { seed } from "./seed/seed";

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  const handle = createDb(url);
  await runMigrations(handle.db, Boolean(url));
  const started = Date.now();
  await seed(handle.db, {
    now: process.env.SEED_NOW ? new Date(process.env.SEED_NOW) : new Date(),
    from: process.env.SEED_FROM,
    log: console.log,
  });
  await handle.close();
  console.log(
    `Seeded ${url ? "Postgres" : "local PGlite"} in ${Math.round((Date.now() - started) / 1000)}s.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
