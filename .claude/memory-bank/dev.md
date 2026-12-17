# Local dev

1. `npm run db:start` — embedded Postgres on :54329, data in `.dev-db/` (keep running).
2. `npm run db:migrate && npm run db:seed` (first time / after schema change; `npm run db:generate` to create migrations).
3. `npm run dev -w @hrms/api` — API on :4000.
4. `npm run dev -w @hrms/web` — web on **:3001** (3000 is used by the logging portal).

Email locally: `apps/api/.env` has SMTP_HOST/PORT/SECURE for Gmail + a generated EMAIL_SECRET (2026-12-17); the user fills SMTP_USER/SMTP_PASSWORD (Loma Gmail app password). Empty `KEY=` values break env validation: comment them out instead.

Env: `apps/api/.env` (WEB_ORIGINS=http://localhost:3001, SEED_*), `apps/web/.env.local` (API_URL=http://localhost:4000). Both gitignored.

Tests: `cd apps/api && npm run test:e2e` (sets COOKIE_SECURE=false; leaves companies acme, a-*, b-*, c-* in the DB).

## Test logins (http://localhost:3001, or http://demo.localhost:3001 to prefill workspace)
| Who | Workspace | Email | Password |
|---|---|---|---|
| Demo company admin | demo | admin@demo.local | change-me-please |
| Employee | demo | sara@demo.local | sara-pass-123 |
| Second company | acme | admin@acme.local | acme-pass-123 |
| Platform admin | (empty) | owner@hrms.local | change-me-please |

## Deploy runbook (Vercel + Neon, done 2026-12-16)
- API project `loma-ex2o` → https://loma-ex2o-sooty.vercel.app (root apps/api, preset NestJS, region fra1). Web `loma-web` → https://loma-web-two.vercel.app (root apps/web, Next.js).
- Both: install `cd ../.. && npm ci --include=dev`, build `cd ../.. && npx turbo run build --filter=@hrms/<api|web>`, output empty. Push to main redeploys.
- API env: DATABASE_URL (loma_app, pooled host), NODE_ENV=production, COOKIE_SECURE=true, TRUST_PROXY=true, WEB_ORIGINS=https://loma-web-two.vercel.app, BLOB_* (private Blob store, fra1). Web env: API_URL=https://loma-ex2o-sooty.vercel.app (no NEXT_PUBLIC_ROOT_DOMAIN on *.vercel.app).
- Neon (eu-central-1): owner role neondb_owner, app role loma_app. Schema change: `cd apps/api && DATABASE_OWNER_URL='<unpooled owner url>' DATABASE_APP_ROLE=loma_app npm run db:migrate` before the API deploy goes live. Seed: add DATABASE_URL=<owner url> SEED_DEMO_COMPANY=demo npm run db:seed.
- Gotchas fixed: NODE_ENV=production skips devDeps (hence --include=dev); turbo build env must list API_URL; no CJS packages that require() ESM Nest (throttler removed); no top-level await in main.ts.
- Live logins: demo admin@demo.local / owner@hrms.local (change-me-please). hr@/youssef@/laila@demo.local NOT created yet (blocked).
