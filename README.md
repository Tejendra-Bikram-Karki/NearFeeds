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

## Sample data

To see every part of NearFeeds working without typing anything in, load the sample data
around the Kathmandu Valley:

```bash
pnpm demo:seed            # adds it (run again to see the logins)
pnpm demo:seed --reset    # removes it and adds it again
pnpm demo:seed --remove   # removes it
pnpm demo:code            # the demo admin's current two-factor code
```

It adds 12 people, 7 organizations with 16 jobs, a café, a hotel, a supermarket and a
restaurant on Explore, two offers, two tours, feed posts with photos and comments, six
reels (one running as a sponsored ad, one waiting for review), Walk Together walkers with
invites, applications at different stages and a few conversations. It also switches on the
sectors it uses. Every account has an `@demo.example.com` address and the password
`NearFeeds@2026` (set `DEMO_PASSWORD` to change it):

| Account                                   | What to try                                                        |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `admin@demo.example.com`                  | Super Admin: reviews, sponsored reel waiting, Import places        |
| `rohan@demo.example.com`                  | Employer: Kathmandu Tech Labs, IT jobs and a shortlisted applicant |
| `sita@demo.example.com`                   | Employer: Himalayan Brew Café, café listing, offer, sponsored reel |
| `anisha@demo.example.com`                 | Job seeker: applications, saved jobs, a walk invite, messages      |
| `bikash@`, `nisha@`, `suman@`, `prakash@` | More job seekers and walkers                                       |
| `pema@`, `maya@`, `kiran@`, `deepa@`      | Hotel, trekking, hospital and supermarket owners                   |

The demo admin signs in with two-factor already on: add the secret the seed prints to an
authenticator app, or run `pnpm demo:code`. The secret is
new each time the data is seeded. The seed never adds data in production (`--remove` still
works there). Integration tests expect a fresh database (most sectors closed), so run
`pnpm demo:seed --remove` before them.

## Importing nearby businesses

Admins fill Explore from **Admin → Import places** (`/admin/import`):

- **From OpenStreetMap**: search a town, use your location or click the map, choose
  Restaurants, Hotels and stays, Shops, Services and Education together, and import them in
  one go. Running it again refreshes the same places instead of adding copies.
- **From a spreadsheet**: upload or paste a CSV with `name`, `lat` and `lng` (optional
  category, address, city, phone, website, hours, description and features) into any sector
  that lists places. A template is on the page.

Imported places belong to the NearFeeds Directory organization until their owners post
their own listing.

## Importing jobs from other sites

**Admin → Job import** (`/admin/job-import`) brings open jobs in on a schedule. It is off
until an admin presses **Start imports**; **Stop imports**, optional start and stop dates,
and **Take them all down now** control when it runs. The worker checks the schedule every
minute.

| Source        | What                                             | Needs                                                        |
| ------------- | ------------------------------------------------ | ------------------------------------------------------------ |
| Himalayas     | Remote jobs open to people in the chosen country | Nothing                                                      |
| ReliefWeb     | NGO and UN jobs in the chosen country            | An [app name](https://apidoc.reliefweb.int/) they approve    |
| Partner feeds | RSS, job XML or JSON from any other portal       | That portal's permission (Merojob and Kumari Job require it) |

Each job shows its real employer, credits its source, and sends people there to apply. It is
kept out of the sitemap, search engines and JobPosting markup, as Himalayas requires. A
job closes when a source's full list no longer has it, and otherwise lapses three days after
it was last seen, so stopping imports never leaves dead jobs up. On-site jobs need a town in
the place list (or `lat` and `lng`); others are skipped and counted on the page. Feed fields
are read by common names: `title`, `url`, `id`, `company`, `description`, `city`, `country`,
`lat`, `lng`, `type`, `category`, `date`, `deadline`, `salary_min`, `salary_max`, `currency`.

## Admin switches and settings

**Admin → Settings and switches** turns whole parts of NearFeeds on or off for everyone
(Feed, Messages, Walk Together, Earn, and the Explore sectors), with nothing deleted. The
same page tunes the longest custom search distance (500 km by default, up to 1,000), Earn
points and ad spacing, Walk Together safety thresholds, and an announcement shown across
the top of every page. The web app reads these from `GET /api/v1/platform/config`.

## Repository layout

```text
apps/
  web/          Next.js app: public site, seeker, employer and admin areas
  api/          NestJS API
  worker/       NestJS background worker (heartbeat, notification emails, job imports)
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
