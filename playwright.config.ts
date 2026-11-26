import { defineConfig } from "@playwright/test";

const PORT = 3218;

/** Runs the production build against the local seeded database: pnpm db:seed && pnpm build first. */
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1, // PGlite is a single connection
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: "",
      DATABASE_URL_READONLY: "",
      BLOB_READ_WRITE_TOKEN: "",
      NVIDIA_API_KEY: "",
      AUTH_SECRET: "e2e-only-secret-not-for-production",
      AUTH_TRUST_HOST: "true",
      CRON_SECRET: "e2e-cron",
    },
  },
});
