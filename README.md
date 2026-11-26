# GridSense

Factory energy intelligence platform. The spec is [ARCHITECTURE.md](ARCHITECTURE.md).

## Run locally

No database server is needed: with `DATABASE_URL` unset or empty, an embedded Postgres (PGlite) is used in `.pglite/`.
If `.env.local` points at Neon, start with `DATABASE_URL=` to stay local.

```bash
corepack pnpm install
DATABASE_URL= corepack pnpm db:seed      # demo factory, about 40 s and 1 GB on disk
echo 'AUTH_SECRET=any-long-local-string' >> .env.local   # if not already set
DATABASE_URL= corepack pnpm dev
```

Open http://localhost:3000 and choose "Explore demo factory".

## Checks

```bash
corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test
corepack pnpm test:live   # real model: needs NVIDIA_API_KEY in .env.local, costs credit, about 6 minutes
DATABASE_URL= corepack pnpm db:seed && corepack pnpm build && corepack pnpm test:e2e
```

`test:e2e` needs `pnpm` on PATH (`corepack enable`) and `corepack pnpm exec playwright install chromium` once.

## Environment

See [.env.example](.env.example). What stays off without a value:

| Variable                                       | Without it                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `AUTH_SECRET`                                  | Nobody can sign in (required)                                      |
| `NVIDIA_API_KEY`                               | The analyst says it is not switched on                             |
| `AUTH_GOOGLE_ID` / `SECRET`, `AUTH_RESEND_KEY` | Only the demo button is offered                                    |
| `BLOB_READ_WRITE_TOKEN`                        | Uploads post straight to the server (limited to ~4.5 MB on Vercel) |
| `UPSTASH_REDIS_REST_URL` / `TOKEN`             | Rate limits are kept in Postgres                                   |
| `CRON_SECRET`                                  | Cron routes refuse every request                                   |

**Before a public launch:** set `DEMO_LOGIN=off`, or accept that anyone can sign in to the demo organisation as a
manager, upload files into it and spend AI credit (capped by `AI_DAILY_LIMIT`, default 300 messages a day).

## Database

`db:*` scripts read the shell environment: export `DATABASE_URL_UNPOOLED` to target Neon.
Re-seeding deletes and recreates only the demo organisation. Seeding Neon takes about 30 minutes from India.

`run_readonly_sql` uses `DATABASE_URL_READONLY`, a login role that is a member of `gridsense_readonly`:

```sql
CREATE ROLE gridsense_reader LOGIN PASSWORD '...' IN ROLE gridsense_readonly;
```

## Tenancy

All tenant queries must go through `withOrg()` (`src/lib/db/rls.ts`). It sets `app.org_id` **and** switches to the
`gridsense_app` role, because Neon's default role bypasses row-level security. A query without `withOrg` is not isolated.

## Where this differs from the spec

- Schema: `idle_kwh` on rollups; `org_id`/`id` on `chat_messages` and `production_output`; Auth.js and rate-limit tables;
  child tables use `(org_id, id)` foreign keys because foreign-key checks bypass RLS.
- 3D labels are plain DOM positioned from the camera, not drei `<Html>`, which crashed with React 19.
- No `loading.tsx` under `(app)`: with one, some production navigations never completed.
- PDF text uses `unpdf` instead of `pdf-parse`; SheetJS is installed from its own CDN (npm's copy is outdated).
- TanStack Table v8.
- Machines are boxes and cylinders, not GLB models; the landing page uses SVG scenes, not renders and video clips.
- Crons run daily (`vercel.json`), as the Hobby plan allows. The spec's 15-minute rollup needs a paid plan.
- The dashboard "insight of the day" is computed from the data on load, not written by the AI in a cron.
- Not built: pinning charts to a custom dashboard, CRM sync, `/api/ingest`, voice, document search (phase 2).

## The analyst with the real model

The §15 M4 prompts are in `tests/acceptance.live.test.ts`. They passed twice in a row on 27 Nov 2026 with the
default NVIDIA model. The model is not deterministic, so rerun them after changing the model, prompt or tools.

- Analytical answers took roughly 25 to 130 seconds; jokes and refusals a few seconds.
- The model sometimes typed tool calls as text or misformatted rupees (once 10x too high). Mitigations: low
  temperature, ready-formatted `*_text` money values, and stripping leaked markup. The check that every ₹ figure
  comes from a tool runs only in the test, not in the app.
- Figures other than rupees are not checked automatically.

## Not yet verified

- Google and email sign-in.
- Anything running on Vercel, including Blob client uploads and cron triggers.
- Lighthouse score, 3D bundle size and frame rate targets.
