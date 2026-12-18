# Deploying NearFeeds

NearFeeds ships as three Docker images built from the root `Dockerfile`:

| Image     | What it runs                                                       |
| --------- | ------------------------------------------------------------------ |
| `api`     | The NestJS API on port 4000 (`/api/v1`).                           |
| `web`     | The Next.js site on port 3000. It forwards `/api/v1/*` to the API. |
| `migrate` | Applies database migrations and the seed, then exits.              |

`docker-compose.prod.yml` runs them on one server together with PostgreSQL
(PostGIS), Redis, S3-compatible file storage (SeaweedFS) and Caddy, which
serves everything over HTTPS with free, automatically renewed certificates.

## 1. What you need

- A Linux server with Docker Engine and the Compose plugin. 1 vCPU, 2 GB RAM
  and 50 GB disk is enough to launch if the images are built elsewhere (the
  Deploy workflow does this); building on the server needs 4 GB. A 1 GB server
  ($6 DigitalOcean droplet) also works with swap and the 1 GB settings: see
  [HOSTING-1GB.md](HOSTING-1GB.md).
- Two DNS names pointing at the server, for example
  `nearfeeds.example.com` (the site) and `files.nearfeeds.example.com` (uploads).
- Ports 80 and 443 open.
- An SMTP account for email (Amazon SES, Postmark, Mailgun, Zoho and others).
- A map tile provider whose licence allows production traffic (MapTiler,
  Stadia Maps, Thunderforest…). OpenStreetMap's own tile server is for
  development only.

## 2. Configure

```bash
git clone https://github.com/Tejendra-Bikram-Karki/NearFeeds.git && cd NearFeeds
cp deploy/.env.production.example deploy/.env.production
```

Fill in every value in `deploy/.env.production`:

- Domains: `APP_DOMAIN`, `FILES_DOMAIN`, `WEB_PUBLIC_URL`, `CORS_ORIGINS`,
  `S3_ENDPOINT` (`https://` + `FILES_DOMAIN`).
- Secrets: `POSTGRES_PASSWORD` (also inside `DATABASE_URL`),
  `S3_SECRET_ACCESS_KEY` and `MFA_ENCRYPTION_KEY`. Generate each with
  `openssl rand -base64 32`. Keep the MFA key safe: losing it turns off
  every member's two-factor sign-in.
- Email: `SMTP_*` and `EMAIL_FROM`.
- Maps: `NEXT_PUBLIC_MAP_TILE_URL` and `NEXT_PUBLIC_MAP_ATTRIBUTION`. These are
  built into the web image, so rebuild after changing them.

Never commit `deploy/.env.production`; `.gitignore` already excludes it.

## 3. Start

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env.production up -d --build
```

The first start builds the images (5 to 10 minutes), runs migrations and the
seed, then starts the API, the site and Caddy. Check it:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env.production ps
curl https://nearfeeds.example.com/api/v1/health/ready
```

`ready` reports `"status":"ok"` once the API, database, Redis and the
background worker are all up. The worker sends notification emails and closes
unpaid orders and ended boosts; if it is down, `ready` reports `degraded` and
the site keeps working.

## 4. Create the first admin

1. Sign up on the site with your own email and confirm the code.
2. Make that account Super Admin:

   ```bash
   docker compose -f docker-compose.prod.yml --env-file deploy/.env.production \
     run --rm migrate npm run -s admin:grant -- you@example.com
   ```

3. Log in, turn on two-factor sign-in under Account → Security (required for
   admins), then open **Admin**.
4. Under **Admin → Sectors**, switch on the sectors you are launching with, add
   your own sectors, their listing fields and categories.

## 5. Updates

**Push to deploy (recommended).** `.github/workflows/deploy.yml` builds the
images on GitHub after CI passes on `main`, pushes them to ghcr.io, and runs
`deploy/deploy.sh` on the server over SSH. That script backs up the database,
pulls the new images, restarts and waits until the API is ready. It is off
until the repository variable `DEPLOY_ENABLED` is `true`. Step-by-step setup,
including the secrets it needs, is in [GO-LIVE.md](GO-LIVE.md).

**By hand**, building on the server:

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file deploy/.env.production up -d --build
```

Migrations run automatically before the new API starts. Sessions survive a
restart because they live in Redis.

## 6. Backups

Back up the database daily and before every update:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env.production \
  exec -T postgres pg_dump -U nearfeeds -Fc nearfeeds > nearfeeds-$(date +%F).dump
```

`deploy/backup.sh --files` does both and keeps 14 days; run it from cron as
shown in [GO-LIVE.md](GO-LIVE.md#11-backups).

Also back up the `storage-data` volume (uploaded photos, CVs and videos), or use
a managed S3 service with versioning. Copy backups off the server.

## Using managed services instead

Each bundled service can be swapped for a managed one by changing its URL in
`deploy/.env.production` and removing the service from the compose file:

- Database: any PostgreSQL 18 with PostGIS 3 (`DATABASE_URL`).
- Redis: any Redis 7+ (`REDIS_URL`, `rediss://` for TLS).
- Files: AWS S3, Cloudflare R2, Backblaze B2… (`S3_*`). Allow browser `PUT`
  and `GET` from your site's origin in the bucket's CORS settings, because
  browsers upload directly with signed links.

## Before launch checklist

- [ ] All secrets are long and random, and stored outside the server too.
- [ ] Email arrives (sign up with a new address) and lands outside spam: set
      SPF, DKIM and DMARC for the sending domain.
- [ ] Map tiles come from a production provider.
- [ ] Two-factor sign-in is on for every admin.
- [ ] `SWAGGER_ENABLED=false` and `SMS_PROVIDER=none` (until an SMS provider is
      connected).
- [ ] Daily database and file backups run, and one restore has been tried.
- [ ] Terms of use and privacy policy are published (Walk Together and Earn
      need them before opening).
- [ ] Earn points have no cash value until payouts are reviewed by a lawyer.
