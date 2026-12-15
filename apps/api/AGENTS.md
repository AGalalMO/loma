# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

## This app

The HRMS API: a multi-tenant SaaS sold to many companies. `src/main.ts` creates the app with `configureApp` (`src/app.setup.ts`: `/api` prefix, CSRF origin check, security headers) and listens on `PORT` (4000). `src/app.module.ts` wires authentication, then authorization, the throttler, the global Standard Schema pipe, and the modules.

Rules that keep tenants apart and data safe:

- **Tenant data goes through `TenantDb.run`** (`src/database/database.ts`). It sets `app.company_id` for the transaction, and Postgres row-level security hides and refuses every other company's rows. `SystemDb` turns that off and is only for sign-in, the session loader, the platform back office and the seed.
- A new tenant table has `company_id`, `.enableRLS()` and `tenantIsolation('<table>')` (`src/database/schema/columns.ts`). A table referencing another tenant row uses a composite foreign key on `(id, company_id)` so a row can't mix two companies.
- The API connects as `hrms_app`, which owns nothing, so RLS applies. Migrations run as `hrms_owner` (`npm run db:migrate`, which also grants `hrms_app`).
- Editable records have `version` (`stamps()`); updates go through `updateVersioned`, which answers 409 `version_conflict` when someone saved in between.
- Every change is audited with `AuditService.record(tx, …)` in the same transaction.
- Every route declares access: `@Can(Policy, 'ability')`, or `@Public()`. Abilities read permissions from `@hrms/shared` (`PERMISSIONS`), which roles grant and which count only while the company has the module.
- Request and response shapes live in `@hrms/shared` (Zod schemas and DTO types), shared with the web app. Validate with `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema: idParam })`.
- Constraint errors become 409/400 through `rethrowConstraint`; user text in `ilike` goes through `escapeLike`.

Local setup: `npm run db:start` (embedded Postgres on 54329, no Docker), `npm run db:migrate`, `npm run db:seed`, then `npm run dev`. The seed prints the accounts it creates (see `.env`).

Tests: unit tests sit beside the code as `*.spec.ts`; `test/core.e2e-spec.ts` checks the tenant, version, admin and access guarantees against the local database (`npm run test:e2e`, after the seed). When a task says how to test, follow it; otherwise cover the behaviour you change with focused tests.
