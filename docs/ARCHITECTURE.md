# Architecture

The approved architecture package (NF-ARCH-001) is the source of truth for design
decisions. This file summarises what is in the codebase today.

## Principles

- Modular monolith: one API process and one worker process, no microservices.
- Platform core and marketplace core are sector-independent; Jobs is a vertical module.
- Every organization-owned row carries `organization_id`; isolation is enforced in
  services, by composite foreign keys and by PostgreSQL row-level security.
- All location queries run on the server with PostGIS (`geography`, `ST_DWithin`,
  GiST indexes). Candidate coordinates never leave the API.
- Billing exists from the start but every charging switch is off in Phase 1
  (`ops.system_settings`).

## Runtime

| Unit   | Path          | Role                                                                     |
| ------ | ------------- | ------------------------------------------------------------------------ |
| Web    | `apps/web`    | Next.js. Calls the API; never touches the database                       |
| API    | `apps/api`    | NestJS. REST `/api/v1`, OpenAPI at `/docs`, health at `/api/v1/health/*` |
| Worker | `apps/worker` | NestJS application context running BullMQ processors and Job Schedulers  |

API and worker communicate through the database outbox (from M2) and Redis queues.

## Cross-cutting conventions (implemented in M1)

- **Errors:** RFC 9457 problem details (`application/problem+json`) with a stable `code`
  from `@nearfeeds/constants` and the `requestId`. 5xx responses never include internals.
- **Request IDs:** taken from a well-formed `x-request-id` header or generated, echoed on
  the response and attached to every log line.
- **Logging:** structured JSON with pino; pretty output in development only.
- **Configuration:** environment validated with Zod at startup; the process refuses to
  start on invalid configuration.
- **Health:** `/health/live` (process up) and `/health/ready` (database with PostGIS,
  Redis, worker heartbeat). A missing worker reports `degraded`, not `down`.
- **Security headers:** Helmet defaults; CORS restricted to `CORS_ORIGINS`.

## Milestones

M1 foundation (this) → M2 identity, access and audit → M3 organizations and candidate
profiles → M4 jobs, discovery and matching → M5 applications (closed beta) → M6
recruitment and communication → M7 alerts, analytics and administration → M8 SaaS
foundations and hardening → M9 production launch.
