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
- **Logging:** structured JSON with pino; pretty output in development only. Invitation
  tokens, coordinates and search text are left out of logged addresses.
- **Flood limit:** 1,200 requests a minute per address, counted in memory, on top of the
  Redis limits below.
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
  The worker deletes sessions 30 days after they end and codes 7 days after they expire.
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

## Organizations and candidate profiles (implemented in M3)

- **Organizations:** anyone signed in can create one (up to 10) and becomes its owner. The
  slug is generated from the name (`-2` style suffix when taken) and gives the public
  page `/companies/<slug>`. Statuses: active, suspended (read-only for members, set by
  platform admins with a reason) and closed.
- **Tenant access:** org routes live under `/orgs/:orgId`. `OrgPermissionsGuard`
  (`@RequireOrgPermissions(...)`) loads the caller's membership and role permissions;
  non-members get 404 (the organization's existence is not disclosed), members without
  the permission get 403 `TENANT_FORBIDDEN`, and suspended organizations refuse unsafe
  methods. A database trigger stops a member from holding a platform role or another
  organization's custom role.
- **Team:** invitations by email only, token stored hashed, 7-day expiry. Accepting needs a
  signed-in account whose confirmed email matches. The owner role moves only by
  ownership transfer, which asks for the owner's password; the old owner becomes an
  admin. Custom roles cannot include `org.ownership.transfer`.
- **Branches:** each has one location; at most one head office per organization (partial
  unique index).
- **Verification ("Business Verified"):** the organization uploads its registration
  certificate and PAN/VAT document (Q8) and a platform reviewer approves or declines with
  a reason. Changing name, legal name, PAN or registration number after approval resets
  the badge. Opening a document as an admin is audited.
- **Locations:** `geo.locations` stores a `geography(Point, 4326)` with GiST indexes,
  limited to Nepal's bounding box. For candidates a display point snapped to a 500 m grid
  (EPSG:3857) is stored too; the API never returns candidate coordinates. The web offers
  a town list and "Use my current location"; M4 adds place search over `geo.localities`.
- **Candidate profiles:** one per user; headline, summary, salary range, availability, job
  types, work modes, radius, experience (total merges overlapping periods), education,
  skills (unknown names are stored unapproved and never suggested), languages and a
  resume. Visibility: private, discoverable by employers, or public (Q4: signed-in users
  only, reduced fields, never indexed); profiles can be paused and contact details hidden.
  Minimum age 18 (Q7). Completeness is shown to the candidate only, never used for ranking.
- **Documents:** uploaded straight to S3 with a presigned PUT, then confirmed by the API,
  which checks size and type. Resumes: PDF/DOC/DOCX up to 5 MB. Verification documents:
  PDF/JPG/PNG up to 10 MB. Downloads are presigned URLs that live 5 minutes.

## Jobs, discovery and matching (implemented in M4)

- **Listings:** sector-neutral `market.listings` (title, description, status, lifetime,
  workplace branch, category) with a jobs extension in `jobs.job_postings` (type, work
  mode, openings, salary, experience, education, benefits, skills). The branch must belong
  to the same organization (composite foreign key). Statuses: draft, pending_approval,
  published, paused, closed, rejected; "expired" is computed from `expires_at`.
- **Publishing (Q3):** jobs from Business Verified organizations go live at once; others
  wait for a platform moderator (`/admin`), who approves or declines with a reason. Editing
  the title or description of a live job from an unverified organization sends it back
  for review. Lifetime defaults to 30 days, 7 to 90 allowed (Q11); expired jobs can be
  published again.
- **Discovery:** stage 1 is PostGIS `ST_DWithin` plus filters, nearest 500 rows; stage 2
  is a TypeScript scorer (v1: skills .30, proximity .25, experience .15, salary .10,
  category .10, education .05, availability .05) that returns reasons and what is
  missing. Gender, age and date of birth are never inputs. Bands: strong 70+,
  reasonable 50+. When few jobs are found the response counts what the next two radius
  stops would add; the radius never grows by itself. Remote jobs are a separate section
  scored without proximity.
- **Map:** MapLibre GL with raster tiles from `NEXT_PUBLIC_MAP_TILE_URL` (OpenStreetMap's
  public tiles by default, which are for development only). Job pins sit at the branch
  (a business address); candidates are never shown on a map.
- **Candidate discovery for employers:** searches discoverable and public profiles that
  are not paused around a branch, using the 500 m display point and whole-kilometre
  distances. Searches and profile views are audited and rate limited per organization.
  Contact details are never shown here (Q5: only after the candidate applies, M5).

## Applications (M5, in sprints)

- **Sprint 1:** a signed-in candidate with a profile headline applies to a live job
  with an optional note, follows it under "My applications" and can withdraw it (and apply
  again later). Applying twice returns the first application: the unique job-and-candidate
  pair makes it idempotent, so no `Idempotency-Key` header is needed for this endpoint.
- **What the employer receives is frozen:** `recruit.applications.profile_snapshot` holds
  the employer view of the profile plus email and phone (applying is the consent to share
  them, Q5), and `resume_document_id` the resume sent. A resume sent with an application
  that is not withdrawn cannot be deleted.
- **History:** `recruit.application_events` is append-only (a trigger refuses UPDATE and
  direct DELETE; foreign-key cascades still work). Submitting and withdrawing are audited.
- **Sprint 2:** employers see applicants per job with stage counts, open an
  application (the frozen profile, contact details, resume link, history) and move it to
  reviewing, shortlisted, not selected or hired; the candidate sees the new status.
  Opening a new application moves it to reviewing (now called screening). Views and moves are audited. After a
  candidate withdraws, contact details, note and resume are hidden from the employer.
- **Sprint 3: hiring pipeline.** Stages are New, Screening, Shortlisted,
  Interview scheduled, Interviewed, On hold, Hired, Declined (the candidate turned it
  down), Rejected (the team did not select them) and Withdrawn. A step tracker shows the
  main path; on hold, declined, rejected and withdrawn branch off it.
  - **Hand-offs:** an application can be assigned to one teammate whose role can manage
    applications or write interview feedback. Managers assign anyone; the assignee can
    hand it on. Members without `applications.read` (interviewers) see only what is
    assigned to them or that they interview for. Contact details need
    `candidates.profile.view` and the resume `candidates.resume.view`, so viewers see
    counts but not candidates.
  - **Interviews** (`recruit.interviews`): one upcoming interview per application (partial
    unique index), with time, length, mode, place or link, interviewer and a message to
    the candidate. Scheduling moves the application to Interview scheduled and hands it to
    the interviewer. Completing records a recommendation and feedback (visible to
    `interviews.feedback.read` and the interviewer), moves it to Interviewed and hands it
    back to whoever scheduled it. Cancelling returns it to Shortlisted. Rejecting,
    hiring or a withdrawal cancels any upcoming interview.
  - **Activity:** `application_events` gains a private `note` and `metadata`. Candidates
    see only status changes and interviews, never notes or hand-offs, and see On hold as
    "Being reviewed".
- **Sprint 4 (this): notifications.** `ops.notifications` holds in-app notifications and
  is also the email outbox: the API writes the row in the same transaction as the change
  it describes, and the worker (`notifications` queue, every 5 s) claims pending emails
  with `FOR UPDATE SKIP LOCKED` and a 2-minute lease, sends them over SMTP, and retries
  failures with back-off (2, 4, 8, 16 min; failed after 5 attempts). Emails go only to
  verified addresses of active accounts.
  - Candidates: being reviewed and interview done (in-app); shortlisted, interview
    invitation or cancellation, hired and rejected (in-app and email). On hold and
    hand-offs are never shown.
  - Team: new applicants reach members who manage applications; hand-offs and interview
    assignments reach that teammate; feedback reaches whoever scheduled the interview;
    withdrawals reach the assignee.
  - Web: a bell with the unread count (refreshed every 30 s and on focus), a panel of
    recent updates and `/notifications`.
- **Next sprints:** screening questions and saved jobs, then candidate invitations and
  email preferences.

## Milestones

M1 foundation → M2 identity, access and audit → M3 organizations and candidate
profiles → M4 jobs, discovery and matching → M5 applications (closed beta, in progress) → M6
recruitment and communication → M7 alerts, analytics and administration → M8 SaaS
foundations and hardening → M9 production launch.
