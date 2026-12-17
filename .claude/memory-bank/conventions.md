# Conventions (user preferences: follow strictly)

- **No heavy UI libraries**: no lucide, radix, shadcn, sonner, tailwind-merge. Own Tailwind components + inline SVG icons.
- **All create/edit forms open in a full-height side drawer** on the end side (RTL-aware), not modals or separate pages.
- React Query caching OK with invalidation after writes + server version check (409 → reload prompt).
- Bilingual en/ar, RTL: use logical Tailwind props (`ms-`, `me-`, `start-`, `end-`, `rtl:`). Every UI string goes in en.ts and ar.ts.
- React compiler lint: no setState in effects. Use keyed child forms initialised from props, `useSyncExternalStore`, `useWatch`.
- Prettier: singleQuote, trailingComma all, printWidth 110.
- Every new module: permissions in shared/permissions.ts, tables with company_id + RLS + composite FKs + version, audit writes, e2e test for tenant isolation.
- Verify with typecheck + lint + build (+ `npm run test:e2e` in api) before saying done.
- User wants low token usage: minimum effort, short answers, no unnecessary verification.
- Commit only when asked.
- **Workflow (user decision 2026-12-16):** implement modules back-to-back WITHOUT building/running/testing; one testing round later covers all. Don't propose testing between modules.
- Composite (id, company_id) FKs: never `onDelete('set null')` (it would null company_id too); unlink in code before deleting.
- Next cacheComponents: no `new Date()`/`Date.now()` during render or prerender (use useState initialiser, effects, or server data). i18n keys must be strings (no numeric keys).
- **Memory bank first (user, 2026-12-17):** at the start of any task read the memory bank and work from it; don't re-explore code it already describes. Record every meaningful action, command and decision of the session in it (progress.md; commands/runbooks in dev.md) so later sessions don't redo work.
