# NearFeeds

**Opportunities Around You.** A location-first recruitment marketplace, built as a
multi-sector SaaS platform for every country. Jobs is the first active sector and Nepal
the first market; places, prices, phone numbers and time zones work worldwide.

| Area    | Technology                                                             |
| ------- | ---------------------------------------------------------------------- |
| Web     | Next.js 16 (App Router), React 19, Tailwind CSS 4                      |
| API     | NestJS 12 modular monolith, REST under `/api/v1`, OpenAPI at `/docs`   |
| Worker  | NestJS + BullMQ 6                                                      |
| Data    | PostgreSQL 18 + PostGIS 3.7, Prisma 7, Redis 8                         |
| Tooling | Node.js 26 LTS, pnpm 12, Turborepo, Vitest, Playwright, GitHub Actions |

## Quick start

Prerequisites: Node.js 26 (`nvm use`), pnpm 12, Docker. On Windows, work inside WSL2;
see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). To run it on a server, see
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

```bash
cp .env.example .env
# then set MFA_ENCRYPTION_KEY in .env to the output of: openssl rand -base64 32
pnpm install
pnpm services:up      # PostGIS, Redis, S3-compatible storage, Mailpit
pnpm db:generate
pnpm db:migrate       # applies migrations to the local database
pnpm db:seed
pnpm dev              # web, API and worker with hot reload
```

| URL                                       | What                                    |
| ----------------------------------------- | --------------------------------------- |
| http://localhost:3000                     | Web app                                 |
| http://localhost:4000/api/v1/health/ready | API readiness (database, Redis, worker) |
| http://localhost:4000/docs                | Swagger UI                              |
| http://localhost:8025                     | Mailpit (all outgoing email)            |
| http://localhost:3000/register            | Create an account (codes go to Mailpit) |
| http://localhost:3000/dashboard           | Home after login: profile and employer  |
| http://localhost:3000/jobs                | Find jobs near you, as a list or a map  |
| http://localhost:3000/applications        | Jobs you applied to                     |

Phone codes are printed in the API log in development (`SMS_PROVIDER=log`). To make
yourself the first Super Admin, register and confirm your account, then run
`pnpm admin:grant you@example.com`, turn on two-factor sign-in at `/account/security`
(platform roles need it), then log in again. The **Admin** link in the menu opens the
admin dashboard, where jobs from unverified employers are approved before they show in
search.

## Repository layout

```text
apps/
  web/          Next.js app: public site, seeker, employer and admin areas
  api/          NestJS API
  worker/       NestJS background worker (heartbeat, notification emails)
packages/
  config/       Shared TypeScript and ESLint config
  constants/    Platform constants (radius stops, error codes, queues, sectors)
  validation/   Zod schemas shared by web and API
  ui/           Shared React components and design tokens usage
database/       Prisma schema, migrations, seeds, client factory
docs/           Architecture and development guides
```

## Common commands

| Command                                        | Does                                                            |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                                     | Run web, API and worker                                         |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | Code quality                                                    |
| `pnpm test`                                    | Unit tests                                                      |
| `pnpm test:integration`                        | Tests against real PostGIS and Redis (`pnpm services:up` first) |
| `pnpm test:e2e`                                | Playwright tests (build the web app first)                      |
| `pnpm db:migrate`                              | Create and apply a migration after editing `schema.prisma`      |
| `pnpm db:studio`                               | Browse the local database                                       |

## Contributing

Branch from `main` (`feat/...`, `fix/...`, `chore/...`), commit with
[Conventional Commits](https://www.conventionalcommits.org/), open a pull request,
and merge once CI is green. Never commit `.env` files or secrets.
