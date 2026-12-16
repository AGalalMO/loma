# Project

- Product name: **Loma** (always English, also in the Arabic UI). Repo: github.com/AGalalMO/loma. Code package names stay `@hrms/*`.

- Multi-tenant HR SaaS sold to **medium-sized companies**. Each company = tenant, has a workspace slug (e.g. `demo` → demo.example.com).
- **One Next.js app, one login.** Modules live under URL sections (/users, /timesheet, /academy, /recruitment…); access comes from role permissions + modules enabled for the company.
- Platform admin (no company) manages companies at /platform/companies.
- Reference projects (read-only, single-company): `../barq/hr-academy` (HR feature reference only; no academy module) and `../barq/logging-portal-new/logging-portal` (→ timesheet module).
- Goal: cover all HR work beyond the references: employees, recruitment & interviews, leave, attendance, timesheet, performance, payroll, assets.
- Module keys (packages/shared/src/modules.ts): core, recruitment, academy, leave, attendance, timesheet, performance, payroll, assets.
