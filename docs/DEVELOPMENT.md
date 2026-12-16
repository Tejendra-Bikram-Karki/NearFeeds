# Development setup

The full Windows guide (WSL2, Docker Desktop, Node, pnpm, PATH, GitHub, VS Code) lives in
the project's "NearFeeds local development setup (Windows)" document. Short version:

1. Install WSL2 with Ubuntu and Docker Desktop (WSL 2 engine, Ubuntu integration on).
2. Inside Ubuntu: `nvm install 26`, install pnpm 12, `gh auth login`.
3. Clone into `~/code/nearfeeds` (not under `/mnt/c`, which is slow).
4. Follow the Quick start in the README.

## Local services

| Service               | Image                               | Port               |
| --------------------- | ----------------------------------- | ------------------ |
| PostgreSQL + PostGIS  | `postgis/postgis:18-3.7`            | 5432               |
| Redis                 | `redis:8.12-alpine`                 | 6379               |
| S3-compatible storage | `chrislusf/seaweedfs:4.57` (S3 API) | 8333               |
| Mailpit               | `axllent/mailpit:v1.35`             | SMTP 1025, UI 8025 |

MinIO's community Docker images are no longer published, so SeaweedFS provides the
S3 API locally. Production uses a managed S3 service; the code only speaks S3.

`docker compose stop` keeps data. `docker compose down -v` deletes all local data.

## Database workflow

- Edit `database/prisma/schema.prisma`, then `pnpm db:migrate` (prompts for a name).
- Spatial columns, GiST indexes, row-level security and triggers go into the generated
  migration SQL by hand: create it with
  `pnpm --filter @nearfeeds/database exec prisma migrate dev --create-only --config prisma7.config.ts`,
  edit, then run `pnpm db:migrate`.
- Never edit a migration that has been merged to `main`; add a new one.

## Tests

| Layer       | Tool                        | Where                              |
| ----------- | --------------------------- | ---------------------------------- |
| Unit        | Vitest                      | `src/**/*.test.ts` in each package |
| Integration | Vitest + real PostGIS/Redis | `test/**/*.int.test.ts`            |
| End-to-end  | Playwright                  | `apps/web/e2e`                     |

To run Playwright with an installed Chrome instead of downloading Chromium:
`PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`, or point at any Chromium binary with
`PLAYWRIGHT_EXECUTABLE_PATH`.

End-to-end tests start the built API and web app (`pnpm build` first), need the
Docker services running, and read email codes from Mailpit. They switch the API's rate
limits off (`RATE_LIMITS_ENABLED=false`, refused in production); the integration tests
cover the limits.

## File uploads

Resumes and verification documents go to the S3-compatible storage service, so
`pnpm services:up` must be running. The API creates the bucket (`S3_BUCKET`) on start
outside production. Team invitation emails link to `WEB_PUBLIC_URL`.

## Maps and places

The jobs map uses OpenStreetMap's public tiles unless `NEXT_PUBLIC_MAP_TILE_URL` is set.
Those tiles are fine for local development but not for production traffic. `pnpm dev`,
`build` and `start` copy MapLibre's web worker to `apps/web/public/vendor/` (ignored by
git), because bundlers move the module it normally sits next to. Place search
uses the localities that `pnpm db:seed` loads (Kathmandu Valley areas and major towns,
with approximate centres). After pulling M4 run `pnpm install && pnpm db:deploy &&
pnpm db:seed`. Making an organization Business Verified (from `/admin`) lets its jobs go
live without review.

## Accounts in development

- Email codes land in Mailpit at http://localhost:8025.
- Phone codes appear in the API log as `SMS (log provider, not delivered)`.
- First Super Admin: register and confirm the account, then run
  `pnpm admin:grant you@example.com` (works in PowerShell, cmd and bash). Turn on two-factor
  sign-in at http://localhost:3000/account/security, log out and in again, and an **Admin**
  link appears in the menu. The admin dashboard (http://localhost:3000/admin) has job reviews,
  employer verification, organizations and users. Jobs from employers without the Business
  Verified badge stay out of search until approved there.
- Admin API routes are under `/api/v1/admin` (Swagger at http://localhost:4000/docs).

## Billing and payments

- Everything is free until a super admin turns on a charging switch in **Admin → Settings** (`billing.require_payment_jobs`, `billing.require_payment_listings`, `billing.require_payment_verification`, `billing.require_payment_ads`). Changing one needs an authenticator code and typing `CHARGE`.
- Packages and prices are edited in **Admin → Billing and payments → Packages**. The public `/pricing` page lists every visible package.
- Payment methods are set up in **Admin → Billing and payments → Payment methods**. Secrets are stored encrypted and are never sent back to the browser; leave a secret field blank to keep the saved value.
  - eSewa: product code and secret key (sandbox key is `8gBm/:&EnhH.1/q` with product code `EPAYTEST`).
  - Khalti: live or test secret key.
  - Stripe: secret key and webhook signing secret. Point the Stripe webhook at `https://<api-host>/api/v1/billing/webhooks/stripe` for `checkout.session.completed`.
  - Bank transfer: account details shown to payers; finance staff approve the order after checking the reference.
- Wallet and ledger rows are append-only (a database trigger refuses updates and deletes), so refunds and corrections are new entries.
- The worker's housekeeping job cancels expired pending orders and clears lapsed boosts every five minutes.
