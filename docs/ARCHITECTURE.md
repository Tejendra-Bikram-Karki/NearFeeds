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

## Identity, access and audit (implemented in M2)

- **Accounts:** sign up with an email, a Nepali (or international) mobile number, or both.
  Phone numbers are stored in E.164. An account is active once one contact is confirmed
  with a six-digit code; login needs the identifier used to be confirmed.
- **Passwords:** Argon2id (19 MiB, 2 passes). Length rule only: 10 to 128 characters.
  Unknown accounts take the same time to reject as wrong passwords.
- **Codes:** stored hashed, 10 minutes (30 for password reset), 5 guesses, a new code
  replaces the last, 60 seconds between sends. Email over SMTP; SMS behind one interface
  (`SMS_PROVIDER=log` in development, `none` returns 503 until a Nepali gateway is set up).
- **Sessions:** opaque 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in
  production); only its SHA-256 is stored. 14-day sliding expiry, 60-day cap. Users can
  list and revoke sessions; password change or reset and account disable revoke them.
- **CSRF:** double-submit token (`nf_csrf` cookie echoed in `x-csrf-token`) on every
  unsafe request that carries cookies. The web app calls the API through a same-origin
  `/api/v1` rewrite, so cookies are first-party and CORS is not involved.
- **Two-factor sign-in:** TOTP (RFC 6238) with 10 single-use recovery codes. Secrets are
  encrypted with AES-256-GCM (`MFA_ENCRYPTION_KEY`). After the password, the session is
  limited to the second step for 10 minutes and is replaced by a new one once the code
  passes. Every platform role needs it, checked on each admin request.
- **Rate limits:** Redis fixed windows per IP and per identifier for login, sign-up, code
  sending and code checks; 429 with a problem body. If Redis is down the limiter allows
  the request and logs it.
- **Authorization:** a global `AuthGuard` (routes opt out with `@Public()`) and a
  `PermissionsGuard` (`@RequirePermissions(...)`). The permission catalogue and the 8
  platform and 7 organization system roles live in `@nearfeeds/constants` and are synced
  to the database by `db:seed`. Organization roles are assigned from M3.
- **Audit log:** `ops.audit_logs`, append-only (a trigger rejects UPDATE, DELETE and
  TRUNCATE). Records actor, action, target, IP, user agent, request ID and metadata for
  sign-ups, confirmations, logins, password and two-factor changes, session revocations,
  account disable/enable and role grants. Login attempts also go to `identity.login_events`.

## Milestones

M1 foundation → M2 identity, access and audit (this) → M3 organizations and candidate
profiles → M4 jobs, discovery and matching → M5 applications (closed beta) → M6
recruitment and communication → M7 alerts, analytics and administration → M8 SaaS
foundations and hardening → M9 production launch.
