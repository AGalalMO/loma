# Architecture

npm workspaces + Turborepo. Node >= 24.
- `packages/shared` (@hrms/shared): Zod schemas, DTO types, modules, permissions (`<module>.<resource>.<action>`), DEFAULT_ROLES. Rebuild with tsc after edits.
- `apps/api`: NestJS 12 (ESM, `.js` import suffixes, Vitest), Drizzle 0.45, Postgres.
- `apps/web`: Next.js 16.5 (cacheComponents, partialPrefetching), TanStack Query 5, react-hook-form + zod, Tailwind v4.

## API
- Prefix `/api`. Session cookie `__Host-sid` (`sid` when COOKIE_SECURE=false) via `@nestjs/authentication`; CSRF via `enableCsrfProtection({trustedOrigins: WEB_ORIGINS})`; `useSecurityHeaders()`.
- Authorization: `@Can(Policy,'ability')`; `@Public()` lifts auth+authz. Rate limit: own `RateLimitGuard` (common/rate-limit.ts, in-memory fixed window per route; `@RateLimit({default|account})`): default 300/min per IP, `account` 1000/15min keyed by workspace/email (login lockout). @nestjs/throttler removed: it is CJS and require()s ESM @nestjs/common, which crashes on Vercel's loader.
- Validation: global `StandardSchemaValidationPipe` → `@Body({schema})`, `@Query({schema})`, `@Param('id',{schema: idParam})`.
- Tenancy: Postgres RLS policy `tenantIsolation` on `app.company_id` (`app.bypass_rls` overrides). Use `TenantDb.run` (scoped) / `SystemDb.run` (bypass, platform only). App role `hrms_app` owns nothing; `hrms_owner` runs migrations. Composite FKs (id, company_id) prevent cross-tenant links.
- Optimistic locking: `version` column + `updateVersioned` → 409 `version_conflict`.
- Errors: `rethrowConstraint` maps 23505→409 `duplicate`, 23503→400 `invalid_reference`. Pagination helpers in `common/pagination.ts`.
- Audit: every write records an audit_logs row.
- System role `company_admin` always gets ALL_PERMISSIONS (auth-user.loader). Loader also sets `hasEmployee` / `isManager` on Me; the web menu uses them for self-service vs team pages.
- Public (no sign-in) routes live under `/api/public/*` (careers pages, job feed, apply, offer links): find the company by slug/token with SystemDb, then read/write with `TenantDb.runFor(companyId)`. Web public pages: `/careers/*`, `/offer/*` (listed in proxy PUBLIC_PATHS).
- Outgoing messages: `Messenger` (common/messaging.ts) for email (Resend or SMTP/nodemailer) and SMS (Twilio); company emails go through `CompanyMailer.send(companyId, …)` (company/email.ts: per-company platform/domain/smtp settings). Send after the DB commit and log the result, never fail the request.
- Core controllers: auth/me, users, roles, company, audit-logs, platform/companies, health.

## Web
- Root layout `app/[lang]/layout.tsx` (en/ar, `next/root-params`). `src/proxy.ts` rewrites clean URLs to `/{locale}`, strips `/en|/ar` prefixes, redirects to `/login?next=` with no session cookie.
- `next.config` rewrites `/api/*` → API_URL (same-origin for cookies/CSRF).
- `(app)` group uses `AppShell` (renders after `/me` loads; sidebar from `components/shell/nav.ts`, gated by permissions).
- `lib/`: api.ts (`api()`, `ApiError`, 401 listeners), query.tsx, session.ts (`useMe`, `can`, `switchLocale`), i18n (en.ts dictionary, ar.ts typed `Dictionary`, `useI18n().t`).
- Design (Stitch "HRMS Design System"): tokens in `app/globals.css` @theme (canvas, surface, surface-low, surface-2, line, ink/ink-2/ink-3, brand/brand-2/brand-soft/brand-on-soft, success|warning|danger + -soft/-on-soft); fonts from next/font in root layout. Buttons/filters/badges rounded-full, cards/inputs rounded-xl.
- `components/ui/`: Button, Field (TextField, SelectField, FilterSelect, SearchInput…), Drawer/DrawerForm, ConfirmDialog, Toast, Data (PageHeader, Card, Badge, Avatar, FilterBar, StatCard, Table, Pagination). Icons: `components/icons.tsx` inline SVG.
- Features in `src/features/<name>/` (api.ts hooks + Page + Drawer).
