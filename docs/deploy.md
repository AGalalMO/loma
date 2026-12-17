# Deploying Loma

Three pieces, deployed separately from the same GitHub repo (`AGalalMO/loma`):

| Piece | Where | What it is |
|---|---|---|
| Front | Vercel project `loma-web` (root `apps/web`) | Next.js. The browser only talks to this; `/api/*` is proxied to the back. |
| Back | Vercel project `loma-api` (root `apps/api`), or Render/Railway/Fly | NestJS API. |
| DB | Neon Postgres (Vercel Marketplace → Storage → Neon) | Postgres with row-level security. |

Every push to `main` redeploys front and back. Migrations are a separate step (below).

## 1. Database (Neon)

1. Vercel dashboard → Storage → Create → **Neon**. Pick the region closest to your users (e.g. Frankfurt `fra1`).
2. In the Neon console → SQL editor, create the two roles the app expects. The API must **not** connect as the owner, or row-level security is skipped:

   ```sql
   create role loma_owner login password '<strong-password-1>';
   create role loma_app   login password '<strong-password-2>';
   grant all on database neondb to loma_owner;
   grant create, usage on schema public to loma_owner;
   alter schema public owner to loma_owner;
   ```

3. Note two connection strings (Neon → Connect, **pooled** for the app):
   - `DATABASE_OWNER_URL` = `postgres://loma_owner:…@<host>/neondb?sslmode=require`
   - `DATABASE_URL` = `postgres://loma_app:…@<pooler-host>/neondb?sslmode=require`

4. Run migrations and the first seed **from your machine** (once now, and after every schema change):

   ```bash
   cd apps/api
   DATABASE_OWNER_URL='…owner…' DATABASE_APP_ROLE=loma_app npm run db:migrate
   DATABASE_URL='…owner…' DATABASE_OWNER_URL='…owner…' \
   SEED_PLATFORM_ADMIN_EMAIL=you@yourdomain.com SEED_PLATFORM_ADMIN_PASSWORD='<strong>' \
   SEED_DEMO_COMPANY= npm run db:seed
   ```

   Leaving `SEED_DEMO_COMPANY` empty skips demo data. Sign in with no workspace as the platform admin, then create companies at `/platform/companies`.

## 2. Back (API)

Vercel → Add New → Project → import the repo:

- **Root Directory:** `apps/api` (Vercel installs the whole npm workspace).
- **Framework preset:** NestJS.
- **Build command:** `cd ../.. && npx turbo run build --filter=@hrms/api` (builds `@hrms/shared` first).
- **Node:** 24 (Settings → General).
- **Environment variables:**

  | Name | Value |
  |---|---|
  | `NODE_ENV` | `production` |
  | `DATABASE_URL` | the `loma_app` pooled URL |
  | `WEB_ORIGINS` | `https://loma.app,https://*.loma.app` or your Vercel front URL |
  | `COOKIE_SECURE` | `true` |
  | `TRUST_PROXY` | `true` |

**Uploads (Vercel Blob):** files (employee documents, CVs, sick notes, receipts) go to a **private** Vercel Blob store when `BLOB_READ_WRITE_TOKEN` is set; without it they go to local disk (`STORAGE_DIR`), which is lost on Vercel. In the API project: Storage → Create → Blob (access: private) → Connect to project; Vercel adds `BLOB_READ_WRITE_TOKEN` itself. Redeploy afterwards. Files are only served through the API, which checks access. Hobby plan includes a small free quota (fine for testing).

**Candidate email and SMS (optional):** add to the API project `PUBLIC_WEB_URL` (the web URL, for offer links), `RESEND_API_KEY` + `EMAIL_FROM` (resend.com; verify your sending domain there), and `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (twilio.com). Without them, messages are logged on the application as "not sent".

**Company email (Settings → Email settings):** each company picks how its emails go out.
- *Loma sender* (default): Loma's mailbox with the company name as sender and the company's reply-to. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASSWORD` (a Gmail app password; ~500 emails/day) — or use Resend with `MAIL_DOMAIN` (sends as `<workspace>@MAIL_DOMAIN`).
- *Own domain*: needs `RESEND_API_KEY` (a paid Resend plan for more than one domain). Loma registers the domain with Resend and shows the DNS records to add.
- *Own mailbox (SMTP)*: needs `EMAIL_SECRET` (random, 32+ chars) to encrypt the mailbox passwords. Never change it later, or companies must re-enter their passwords.

## 3. Front (web)

Vercel → Add New → Project → the same repo again:

- **Root Directory:** `apps/web`. **Framework:** Next.js.
- **Build command:** `cd ../.. && npx turbo run build --filter=@hrms/web`.
- **Environment variables:**

  | Name | Value |
  |---|---|
  | `API_URL` | the back's URL, e.g. `https://loma-api.vercel.app` (no trailing slash) |
  | `NEXT_PUBLIC_ROOT_DOMAIN` | `loma.app` (your domain) |

## 4. Domain and company subdomains

- Add `loma.app` **and** `*.loma.app` to the front project (Settings → Domains). A wildcard needs the domain's nameservers pointed at Vercel.
- Each company then signs in at `<workspace>.loma.app`, and the workspace field fills itself. On the plain `*.vercel.app` URL everything works; users just type their workspace.

## Release checklist

1. Push to `main`; Vercel builds front and back.
2. Schema changed? Run `npm run db:migrate` against Neon (step 1.4) **before** the new back goes live.
3. Sign in, check the browser tab shows the Loma icon, and check `/api/health` on the back returns 200.
