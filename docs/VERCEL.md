# Free test deployment: Vercel + Render + Neon + R2

This puts NearFeeds online for free so people can try it. It is for testing,
not for launch: the API sleeps when nobody uses it, and the free plans have
small limits. For the real launch, use the single server in
[GO-LIVE.md](GO-LIVE.md).

Vercel only runs the website. The other parts go to free services:

| Part               | Service                     | Free plan (checked December 2026)                                                     |
| ------------------ | --------------------------- | ------------------------------------------------------------------------------------- |
| Website (Next.js)  | **Vercel** Hobby            | Free, Node 26, Singapore region                                                       |
| API (NestJS)       | **Render** free web service | 512 MB, sleeps after 15 min idle, wakes in about a minute, 750 hours a month          |
| Redis              | **Render** free Key Value   | 25 MB, in memory only (a restart signs everyone out)                                  |
| Database (PostGIS) | **Neon** Free               | 1 GB, PostGIS 3.6 on Postgres 18, sleeps after 5 min idle and wakes in under a second |
| Uploaded files     | **Cloudflare R2**           | 10 GB, no charge for downloads                                                        |
| Email              | **Brevo** Free              | 300 emails a day over SMTP                                                            |

The background worker is left out. Sign-up codes and password resets still
arrive, because the API sends those itself, but notification emails ("someone
applied", "new message") are not sent. The admin health check will say
"degraded" for this reason, which is expected.

```
Phone / browser ──▶ Vercel (website, Singapore) ──/api/v1──▶ Render (API, Singapore)
                                                              ├─▶ Neon (database)
                                                              ├─▶ Render Key Value (Redis)
                                                              └─▶ Brevo (email)
Browser ──signed upload / download links──▶ Cloudflare R2 (photos, CVs, videos)
```

Every step happens in your browser; nothing needs installing on Windows.

## 1. Database: Neon

1. Sign up at [neon.com](https://neon.com) (GitHub sign-in works).
2. **Create project**: name `nearfeeds`, Postgres **18**, region **AWS Asia Pacific (Singapore)**.
3. On the project dashboard, click **Connect**. Turn **Connection pooling off**
   and copy the connection string. It looks like
   `postgresql://neondb_owner:...@ep-...ap-southeast-1.aws.neon.tech/neondb?sslmode=require`.
   This is your `DATABASE_URL`.

The tables, PostGIS and the starting data are created by the API on its first start.

## 2. File storage: Cloudflare R2

1. Sign up at [cloudflare.com](https://dash.cloudflare.com/sign-up), then open **R2 Object Storage**.
2. **Create bucket**: name `nearfeeds`, location **Asia-Pacific**.
3. In the bucket, **Settings → CORS policy → Edit**, paste this, and replace
   the address with your Vercel address from step 5 (you can come back and fix it):

   ```json
   [
     {
       "AllowedOrigins": ["https://nearfeeds.vercel.app"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

4. Back on the R2 overview, **Manage API tokens → Create API token**:
   permission **Object Read & Write**, applied to the `nearfeeds` bucket only.
   Copy the **Access Key ID**, the **Secret Access Key** and the **S3 endpoint**
   (`https://<account-id>.r2.cloudflarestorage.com`). The secret is shown once.

## 3. Email: Brevo

1. Sign up at [brevo.com](https://www.brevo.com) on the Free plan.
2. **Senders, domains & dedicated IPs → Senders → Add a sender**: use an email
   address you own and confirm it.
3. **SMTP & API → SMTP**: copy the **Login** and create an **SMTP key**.

## 4. API and Redis: Render

1. Sign up at [render.com](https://render.com) with GitHub, and allow it to see the `NearFeeds` repository.
2. **New → Blueprint**, pick the repository and branch `main`. Render reads
   `render.yaml` and shows two services: `nearfeeds-api` and `nearfeeds-redis`, both Free, in Singapore.
3. It asks for the values it can't make up:

   | Name                     | Value                                                                           |
   | ------------------------ | ------------------------------------------------------------------------------- |
   | `DATABASE_URL`           | the Neon connection string                                                      |
   | `WEB_PUBLIC_URL`         | `https://nearfeeds.vercel.app` (your Vercel address; fix it later if different) |
   | `CORS_ORIGINS`           | the same address                                                                |
   | `SEED_SUPER_ADMIN_EMAIL` | the email you will sign up with; it becomes the Super Admin                     |
   | `SMTP_USER`              | Brevo SMTP login                                                                |
   | `SMTP_PASSWORD`          | Brevo SMTP key                                                                  |
   | `EMAIL_FROM`             | `NearFeeds <the sender address you confirmed>`                                  |
   | `S3_ENDPOINT`            | R2 S3 endpoint                                                                  |
   | `S3_ACCESS_KEY_ID`       | R2 access key ID                                                                |
   | `S3_SECRET_ACCESS_KEY`   | R2 secret access key                                                            |

4. **Apply**. The first build takes about 10 minutes. When it is live, open
   `https://nearfeeds-api.onrender.com/api/v1/health/live` (Render shows the
   exact address at the top of the service). It should say `ok`.

`MFA_ENCRYPTION_KEY` is generated by Render. Copy it from **Environment** into
your password manager: if it is lost, two-factor sign-in has to be set up again.

## 5. Website: Vercel

1. Sign up at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project**, import `NearFeeds`.
3. **Root Directory**: `apps/web`. Vercel detects Next.js; leave the build
   settings as they are (they come from `apps/web/vercel.json`).
4. **Environment Variables**:

   | Name                          | Value                                                             |
   | ----------------------------- | ----------------------------------------------------------------- |
   | `API_INTERNAL_URL`            | `https://nearfeeds-api.onrender.com/api/v1` (your Render address) |
   | `WEB_PUBLIC_URL`              | `https://nearfeeds.vercel.app` (your Vercel address)              |
   | `SEARCH_INDEXING`             | `off` (keeps the test copy out of Google and AI answers)          |
   | `NEXT_PUBLIC_MAP_TILE_URL`    | `https://tile.openstreetmap.org/{z}/{x}/{y}.png`                  |
   | `NEXT_PUBLIC_MAP_ATTRIBUTION` | `© OpenStreetMap contributors`                                    |

5. **Deploy**. When it finishes, note the address Vercel gives you. If it is
   not `nearfeeds.vercel.app`, update `WEB_PUBLIC_URL` here and redeploy, update
   `WEB_PUBLIC_URL` and `CORS_ORIGINS` on Render, and fix the R2 CORS policy.

OpenStreetMap's tiles are fine for a small test. Switch to a tile provider such
as MapTiler before a public launch.

## 6. Keep the API awake (recommended)

Render's free API sleeps after 15 minutes without visitors, and the first visit
after that waits about a minute. To avoid it, create a free monitor at
[uptimerobot.com](https://uptimerobot.com): **HTTP(s)** monitor,
URL `https://nearfeeds-api.onrender.com/api/v1/health/live`, every **5 minutes**.
One always-on service uses about 744 of Render's 750 free hours a month.

## 7. Make yourself the admin

1. Open your Vercel address, **Sign up** with the email you gave as
   `SEED_SUPER_ADMIN_EMAIL`, and confirm the code from your inbox.
2. On Render, open `nearfeeds-api` → **Manual Deploy → Restart service**. On
   start it sees your account and makes it Super Admin.
3. Log in, turn on two-factor sign-in under **Account → Security**, then open **Admin**
   and switch on the sectors you want testers to see.

## 8. Share it and keep updating it

Send testers the Vercel address. On phones they can use **Add to Home Screen**
to install it like an app.

Your everyday workflow stays the same: push a branch, open a pull request, merge
into `main`. Vercel and Render both deploy `main` automatically. Each pull
request also gets its own Vercel preview link, which talks to the same test API.

## Limits to know

- **First visit after a quiet spell is slow** if you skip step 6.
- **Redis is in memory**: when Render restarts it, everyone is signed out. Data in Neon is safe.
- **Notification emails are off** (no worker). Sign-up codes and password resets work.
- **Neon Free** holds 1 GB, plenty for testing. **R2** holds 10 GB of uploads.
- **Brevo Free** sends 300 emails a day.
- Vercel Hobby is meant for non-commercial use. Move to the server in
  [GO-LIVE.md](GO-LIVE.md), or Vercel Pro, before you charge anyone.

## When something goes wrong

- **The site says it can't reach NearFeeds:** open the Render health address
  from step 4. If it is waking up, wait a minute. If it fails, read **Logs** on
  `nearfeeds-api`; a missing setting is named in the first lines.
- **No sign-up code arrives:** check the Brevo sender is confirmed and look for
  `mail` in the Render logs.
- **Photo uploads fail:** the R2 CORS policy must list the exact Vercel address,
  with `https://` and no trailing slash.
- **Everyone appears to come from one address and gets rate limited:** check
  `TRUST_PROXY_HOPS` is `2` on Render.
