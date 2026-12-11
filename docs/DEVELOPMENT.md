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
`PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`.
