# Going live: hosting and push-to-deploy

This guide takes NearFeeds from your Windows computer to a live site on a
cloud server. Once it is set up, you work as you do now, and every change you
merge into `main` goes live by itself after the tests pass.

```
Your PC ──git push──▶ GitHub ──CI passes──▶ Deploy workflow ──▶ builds images ──▶ your server
                                                                  (ghcr.io)        pulls and restarts
```

Prices below were checked in December 2026; check the provider's page before you buy.

## 1. Pick a server

Start small and grow with traffic. Everything (site, API, background worker,
database, Redis, file storage and HTTPS) runs on one DigitalOcean droplet.

| Stage                   | Droplet (Basic, Regular)      | Price         | When to move up                                           |
| ----------------------- | ----------------------------- | ------------- | --------------------------------------------------------- |
| Cheapest start          | 1 vCPU, 1 GB, 25 GB, 1 TB     | $6/month      | See [HOSTING-1GB.md](HOSTING-1GB.md#when-to-upgrade)      |
| **Start here**          | **1 vCPU, 2 GB, 50 GB, 2 TB** | **$12/month** | Memory regularly above 80 %, or CPU above 70 % for hours  |
| Growing                 | 2 vCPU, 4 GB, 80 GB, 4 TB     | $24/month     | Same signals again                                        |
| Busy                    | 4 vCPU, 8 GB, 160 GB, 5 TB    | $48/month     | Then move the database to DigitalOcean Managed PostgreSQL |
| Weekly backups (add-on) |                               | +20 % ($2.40) | Turn on from day one                                      |

Pick the **Bangalore (BLR1)** region, the closest to Nepal. So **$14.40 a month**
to start, with weekly backups, plus the nightly database copy the server makes
itself (step 11).

**Why 2 GB is enough.** Measured with the production images under load, the
whole stack uses about 500 MB: the site about 170 MB, the API about 130 MB, the
worker about 95 MB, file storage about 120 MB, PostgreSQL about 50 MB and Redis
about 10 MB. `docker-compose.prod.yml` gives each part a heap cap and a memory
limit so the total stays inside 2 GB, and `setup-server.sh` adds 2 GB of swap
as a safety net.

**The one rule on a small server:** never build the images on it. Building
the site needs more memory than the server has. The Deploy workflow builds
them on GitHub and the server only downloads them (step 9). Avoid the
`up --build` command from `docs/DEPLOYMENT.md` on this size.

**Starting on the $6 (1 GB) droplet** works with tighter settings and swap:
follow [HOSTING-1GB.md](HOSTING-1GB.md). It also explains the move to $12.
The example settings file ships the 1 GB values; on 2 GB, delete that block.

Sources: [DigitalOcean droplet pricing](https://www.digitalocean.com/pricing/droplets).

### Growing later

1. Watch **Graphs** on the droplet page (free). Add an alert under
   **Monitoring → Create alert policy**: memory above 85 % for 10 minutes.
2. To grow: **Power off** the droplet, then **Resize → CPU and RAM only** (keep
   this choice, so you can shrink back later), pick the next size and power on.
   It takes about a minute.
3. After resizing, give the parts more room in `deploy/.env.production` (from
   1 GB, first delete the 1 GB block), then re-run the last Deploy in GitHub:

   | Setting              | 2 GB (default) | 4 GB  | 8 GB  |
   | -------------------- | -------------- | ----- | ----- |
   | `API_HEAP_MB`        | 384            | 768   | 1536  |
   | `WEB_HEAP_MB`        | 320            | 512   | 1024  |
   | `WORKER_HEAP_MB`     | 192            | 256   | 512   |
   | `PG_SHARED_BUFFERS`  | 128MB          | 1GB   | 2GB   |
   | `PG_EFFECTIVE_CACHE` | 512MB          | 2GB   | 4GB   |
   | `REDIS_MAXMEMORY`    | 128mb          | 256mb | 512mb |

4. Past that, move the database to Managed PostgreSQL and uploads to Spaces or
   Cloudflare R2 (see "Using managed services instead" in `docs/DEPLOYMENT.md`).

## 2. What else you need

- **A domain**, for example `nearfeeds.com`. Cloudflare Registrar sells `.com`
  at cost, about $10.50 a year, and its DNS is free.
- **Email sending** for sign-up codes and notifications. Brevo's free plan
  sends 300 emails a day, enough to launch. DigitalOcean blocks the usual mail
  ports, so use Brevo's API key (HTTPS) or SMTP on port 2525.
- **Map tiles** with a licence for production (MapTiler, Stadia Maps or
  Thunderforest all have free tiers). OpenStreetMap's own tile server is for
  development only.

## 3. Make an SSH key on Windows

Windows 10 and 11 include SSH. Open **PowerShell** and run:

```powershell
ssh-keygen -t ed25519 -C "nearfeeds-admin" -f $HOME\.ssh\nearfeeds_admin
ssh-keygen -t ed25519 -C "github-deploy"  -f $HOME\.ssh\nearfeeds_deploy -N '""'
```

- `nearfeeds_admin` is for you. Give it a passphrase when asked.
- `nearfeeds_deploy` is for GitHub Actions and has no passphrase.

Show a public key (the `.pub` file) to copy it:

```powershell
Get-Content $HOME\.ssh\nearfeeds_admin.pub
```

## 4. Create the server

On DigitalOcean: **Create → Droplets**.

1. Region: **Bangalore** (BLR1).
2. Image: **Ubuntu 24.04 LTS**.
3. Size: **Basic → Regular → 1 vCPU / 2 GB / 50 GB ($12)**.
4. Authentication: **SSH key → New SSH key**, paste `nearfeeds_admin.pub`.
5. Turn on **Backups** (weekly is enough to start) and **Monitoring**.
6. Create it and copy its **IPv4 address**.

## 5. Point your domain at the server

In your DNS provider, add two **A records** with the server's IP:

| Type | Name    | Value          |
| ---- | ------- | -------------- |
| A    | `@`     | your server IP |
| A    | `files` | your server IP |

`files.yourdomain.com` serves uploaded photos, CVs and videos. On Cloudflare,
set both to **DNS only** (grey cloud) so the server can get its own HTTPS
certificates. You can turn the proxy on later.

## 6. Prepare the server (once)

From PowerShell, in your NearFeeds folder:

```powershell
scp -i $HOME\.ssh\nearfeeds_admin deploy\setup-server.sh root@SERVER_IP:/root/
ssh -i $HOME\.ssh\nearfeeds_admin root@SERVER_IP bash /root/setup-server.sh
```

This installs Docker, opens only ports 22, 80 and 443, adds 2 GB of swap,
turns on automatic security updates, turns off password logins and creates a
`deploy` user.

Let GitHub Actions sign in as `deploy`:

```powershell
Get-Content $HOME\.ssh\nearfeeds_deploy.pub | ssh -i $HOME\.ssh\nearfeeds_admin root@SERVER_IP "cat >> /home/deploy/.ssh/authorized_keys"
```

## 7. Write the production settings on the server

The settings file holds your passwords, so it lives only on the server, never in Git.

```powershell
scp -i $HOME\.ssh\nearfeeds_admin deploy\.env.production.example root@SERVER_IP:/home/deploy/nearfeeds/deploy/.env.production
ssh -i $HOME\.ssh\nearfeeds_admin root@SERVER_IP
```

On the server:

```bash
chown deploy:deploy /home/deploy/nearfeeds/deploy/.env.production
chmod 600 /home/deploy/nearfeeds/deploy/.env.production
# Run this three times and paste each result where a secret is needed:
openssl rand -base64 32
nano /home/deploy/nearfeeds/deploy/.env.production
```

Fill in:

- `APP_DOMAIN`, `FILES_DOMAIN`, `WEB_PUBLIC_URL`, `CORS_ORIGINS` and
  `S3_ENDPOINT` with your domain.
- `POSTGRES_PASSWORD`, plus the same password inside `DATABASE_URL`. Use
  letters and numbers only in this one, because it sits inside a URL.
- `S3_SECRET_ACCESS_KEY` and `MFA_ENCRYPTION_KEY` with the other two secrets.
- `EMAIL_FROM`, and either `BREVO_API_KEY` (Brevo over HTTPS) or the `SMTP_*`
  lines from any provider. With both set, the API key is used.

Save a copy of this file in your password manager. If you lose
`MFA_ENCRYPTION_KEY`, every member's two-factor sign-in stops working.

## 8. Connect GitHub to the server

In GitHub, open the repository, then **Settings → Secrets and variables → Actions**.

**Secrets** tab, **New repository secret**:

| Name                 | Value                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEPLOY_HOST`        | the server IP                                                                                                                                     |
| `DEPLOY_USER`        | `deploy`                                                                                                                                          |
| `DEPLOY_SSH_KEY`     | the whole private key: run `Get-Content $HOME\.ssh\nearfeeds_deploy -Raw \| Set-Clipboard`, then paste                                            |
| `DEPLOY_KNOWN_HOSTS` | the server's fingerprint: run `ssh root@SERVER_IP "ssh-keyscan SERVER_IP YOURDOMAIN"` and paste all of its output (never `ssh-keyscan localhost`) |

**Variables** tab, **New repository variable**:

| Name                          | Value                                       |
| ----------------------------- | ------------------------------------------- |
| `DEPLOY_ENABLED`              | `true`                                      |
| `PUBLIC_URL`                  | `https://yourdomain.com`                    |
| `NEXT_PUBLIC_MAP_TILE_URL`    | your tile provider's URL                    |
| `NEXT_PUBLIC_MAP_ATTRIBUTION` | the attribution text your provider asks for |

Optional but recommended: **Settings → Environments → production → Required
reviewers → you**. Each release then waits for your click in the **Actions**
tab before it goes live.

## 9. First deploy

In GitHub, open **Actions → Deploy → Run workflow**. It builds the images
(about 10 minutes the first time), copies the settings files and starts
everything. When it turns green, open `https://yourdomain.com`.

Then make yourself the Super Admin:

1. Sign up on the live site with your email and confirm the code.
2. On the server, as `deploy`:

   ```bash
   cd ~/nearfeeds
   export IMAGE_REGISTRY=ghcr.io/tejendra-bikram-karki/nearfeeds IMAGE_TAG=$(cat deploy/.current-release)
   docker compose -f docker-compose.prod.yml --env-file deploy/.env.production \
     run --rm migrate npm run -s admin:grant -- you@example.com
   ```

3. Log in, turn on two-factor sign-in under **Account → Security**, then open **Admin**.

## 10. Your everyday workflow

On your PC, nothing changes:

```powershell
git checkout -b my-change
# edit, then test locally with: pnpm dev
git add -A
git commit -m "feat(web): describe the change"
git push -u origin my-change
```

Open a pull request on GitHub. CI runs the tests. When you **merge** it into
`main`, CI runs again on `main`, and if it passes the **Deploy** workflow puts
the change live. It takes about 10 to 15 minutes. Before each release the
server saves a database copy automatically.

**Roll back:** in **Actions → Deploy**, open the last good run and click
**Re-run all jobs**. The images for every release stay on GitHub's registry, so
the server downloads the old one again in a minute or two. A database change is not undone by a rollback; restore a backup
for that (below).

## 11. Backups

Three layers:

1. **DigitalOcean weekly backups** of the whole server (turned on in step 4).
2. **A database copy before every release**, made by `deploy/deploy.sh`.
3. **A nightly copy of the database and uploads.** On the server, as `deploy`,
   run `crontab -e` and add:

   ```
   15 2 * * * /home/deploy/nearfeeds/deploy/backup.sh --files >> /home/deploy/nearfeeds-backups/backup.log 2>&1
   ```

Copies are kept for 14 days in `/home/deploy/nearfeeds-backups`. Download one
now and then, so a copy exists off the server:

```powershell
scp -i $HOME\.ssh\nearfeeds_admin -r root@SERVER_IP:/home/deploy/nearfeeds-backups .\backups
```

**Restore a database copy** (this replaces the live data):

```bash
cd ~/nearfeeds
docker compose -f docker-compose.prod.yml --env-file deploy/.env.production exec -T postgres \
  sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < ~/nearfeeds-backups/db-YYYY-MM-DD-HHMM.dump
```

Try one restore on a spare server before launch, so you know it works.

## 12. Switching on payments (when you are ready to charge)

Everything ships free. Every sector and every paid step is wired to payments and
waits for you to fill in merchant details in **Admin > Billing**:

1. **Payment methods**: open each one you have an account with and paste its codes.
   - eSewa: merchant (product) code and secret key.
   - Khalti: public and secret keys.
   - connectIPS (any Nepali bank): merchant ID, app ID, app name, app password and
     the private key from `CREDITOR.pfx` (`openssl pkcs12 -in CREDITOR.pfx -nocerts -nodes`).
     Ask NCHL to register `https://<your domain>/billing/connectips/return` as the
     success address and `/billing/connectips/cancelled` as the failure address.
   - Card (Stripe): secret key and webhook secret. Webhook: `/api/v1/billing/webhooks/stripe`.
   - PayPal: client ID and secret from a PayPal business app.
   - Bank transfer: bank, account, branch, SWIFT and IBAN. Type `yes` under
     "Ask for a receipt upload" to make payers attach their deposit slip.
     Keep **Mode** on Test until a test payment works, then switch to Live.
2. **Sectors**: choose per sector (restaurants, stays, tours, jobs...) whether a
   listing always pays, is always free, or follows the main switch.
3. **Currencies**: visitors see prices in their own currency at a daily exchange
   rate, fetched automatically. Cards and PayPal charge in that currency; eSewa,
   Khalti and connectIPS charge rupees. You can set your own rate for any currency.
4. **Settings > Charging and payments**: turn on "Charging on", "Take payments" and
   the "pay before" switches you want. Each needs your authenticator code.

## 13. Security checklist

- [ ] Logins to the server use SSH keys only (done by `setup-server.sh`).
- [ ] `deploy/.env.production` exists only on the server and in your password manager.
- [ ] `SWAGGER_ENABLED=false` and `SMS_PROVIDER=none` until SMS is connected.
- [ ] Two-factor sign-in is on for every admin.
- [ ] Email passes SPF, DKIM and DMARC (your email provider shows the DNS records to add).
- [ ] The production environment needs your approval in GitHub (step 8).
- [ ] One backup has been restored successfully.

## When something goes wrong

On the server, as `deploy`, in `~/nearfeeds`:

```bash
export IMAGE_REGISTRY=ghcr.io/tejendra-bikram-karki/nearfeeds IMAGE_TAG=$(cat deploy/.current-release)
alias dc='docker compose -f docker-compose.prod.yml --env-file deploy/.env.production'
dc ps                 # what is running
dc logs --tail 100 api web worker caddy
dc restart api        # restart one part
```

- **HTTPS not working:** check that both DNS records point at the server, and
  that they are "DNS only" on Cloudflare. Caddy logs say why: `dc logs caddy`.
- **Emails not arriving:** check `BREVO_API_KEY` or the `SMTP_*` settings, then
  `dc logs api worker | grep -i email`, which shows what the provider answered.
- **Deploy failed in GitHub:** open the failed step. "Permission denied
  (publickey)" means the deploy key or `DEPLOY_USER` is wrong; "Host key
  verification failed" means `DEPLOY_KNOWN_HOSTS` needs updating. "The API did not
  become ready" means the app itself has a problem: its logs are on the server in
  `~/nearfeeds-logs` (deploy logs on GitHub are public, so they are not shown there).
