# Local dev

1. `npm run db:start` — embedded Postgres on :54329, data in `.dev-db/` (keep running).
2. `npm run db:migrate && npm run db:seed` (first time / after schema change; `npm run db:generate` to create migrations).
3. `npm run dev -w @hrms/api` — API on :4000.
4. `npm run dev -w @hrms/web` — web on **:3001** (3000 is used by the logging portal).

Env: `apps/api/.env` (WEB_ORIGINS=http://localhost:3001, SEED_*), `apps/web/.env.local` (API_URL=http://localhost:4000). Both gitignored.

Tests: `cd apps/api && npm run test:e2e` (sets COOKIE_SECURE=false; leaves companies acme, a-*, b-*, c-* in the DB).

## Test logins (http://localhost:3001, or http://demo.localhost:3001 to prefill workspace)
| Who | Workspace | Email | Password |
|---|---|---|---|
| Demo company admin | demo | admin@demo.local | change-me-please |
| Employee | demo | sara@demo.local | sara-pass-123 |
| Second company | acme | admin@acme.local | acme-pass-123 |
| Platform admin | (empty) | owner@hrms.local | change-me-please |
