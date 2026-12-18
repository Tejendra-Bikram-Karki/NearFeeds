# Hosting on a $6 DigitalOcean droplet (1 GB)

This is the cheapest way to run NearFeeds: everything (site, API, background
worker, PostgreSQL, Redis, file storage and HTTPS) on one **Basic, Regular,
1 vCPU / 1 GB / 25 GB SSD / 1 TB transfer** droplet for **$6 a month**
($7.20 with weekly backups). It suits a launch and the first few hundred
daily visitors. When the business grows, you resize to $12 in a minute
without moving anything (see [Upgrade to $12](#upgrade-to-12-2-gb)).

Everything else, such as SSH keys, DNS, email and GitHub secrets, is the same
as in [GO-LIVE.md](GO-LIVE.md). This page lists the steps in order and says
where the $6 setup is different.

## How it fits in 1 GB

Measured with the production images and the 1 GB settings from
`deploy/.env.production.example`, after 60 seconds of 30 visitors loading
pages at once, with all services held to a single CPU (about 120 requests a second,
no errors):

| Part            | Memory in use    | Hard limit | What keeps it small                                  |
| --------------- | ---------------- | ---------- | ---------------------------------------------------- |
| Site (Next.js)  | 150 to 195 MB    | 256 MB     | 160 MB heap, 16 MB page cache                        |
| API             | 115 to 160 MB    | 300 MB     | 192 MB heap, 4 database connections                  |
| Worker          | about 95 MB      | 176 MB     | 96 MB heap, 2 database connections                   |
| PostgreSQL      | 45 to 60 MB      | 256 MB     | 64 MB buffers, 20 connections, no JIT or parallelism |
| File storage    | about 30 MB      | 160 MB     | Go soft limit of 96 MB (it used 120 MB without it)   |
| Caddy (HTTPS)   | about 15 MB      | 80 MB      | Go soft limit of 48 MB                               |
| Redis           | about 8 MB       | 112 MB     | 48 MB of data at most                                |
| **All of them** | **about 480 MB** |            |                                                      |

Ubuntu, Docker and DigitalOcean's agent take about 200 MB more, which leaves
roughly 300 MB free. Each part has a hard limit, so one part that misbehaves
is restarted alone instead of taking the server down, and **2 GB of swap**
absorbs short spikes such as a release.

**The one rule:** never build the images on this server. Building the site
needs more than 1 GB. GitHub Actions builds them and the server only
downloads them. Never run `docker compose ... up --build` here.

## Step by step

### 1. Make your SSH keys

Same as [GO-LIVE.md step 3](GO-LIVE.md#3-make-an-ssh-key-on-windows).

### 2. Create the droplet

On DigitalOcean: **Create → Droplets**.

1. Region: **Bangalore (BLR1)**, the closest to Nepal.
2. Image: **Ubuntu 24.04 (LTS) x64**.
3. Size: **Basic → Regular → $6/mo (1 GB / 1 CPU, 25 GB SSD, 1000 GB transfer)**.
4. Authentication: **SSH key**, paste `nearfeeds_admin.pub`.
5. Turn on **Monitoring** (free). Turn on **Backups** (weekly, +$1.20).
6. Create it and copy its **IPv4 address**.

### 3. Point your domain at it

Same as [GO-LIVE.md step 5](GO-LIVE.md#5-point-your-domain-at-the-server):
two A records, `@` and `files`, both to the droplet's IP.

### 4. Prepare the server, with swap

From PowerShell, in your NearFeeds folder:

```powershell
scp -i $HOME\.ssh\nearfeeds_admin deploy\setup-server.sh root@SERVER_IP:/root/
ssh -i $HOME\.ssh\nearfeeds_admin root@SERVER_IP bash /root/setup-server.sh
```

Besides Docker, the firewall, security updates and the `deploy` user, this
creates a **2 GB swap file**, keeps it as a safety net only
(`vm.swappiness=10`), and caps Docker's log files so they don't fill the disk.

Check that swap is on:

```powershell
ssh -i $HOME\.ssh\nearfeeds_admin root@SERVER_IP "free -h; swapon --show"
```

You should see `Swap: 2.0Gi`. To use a larger swap file, run the setup with
`SWAP_SIZE=3G bash /root/setup-server.sh` instead. On a 25 GB disk, keep
it at 2 to 3 GB.

Then let GitHub Actions sign in, as in
[GO-LIVE.md step 6](GO-LIVE.md#6-prepare-the-server-once):

```powershell
Get-Content $HOME\.ssh\nearfeeds_deploy.pub | ssh -i $HOME\.ssh\nearfeeds_admin root@SERVER_IP "cat >> /home/deploy/.ssh/authorized_keys"
```

### 5. Write the production settings

Follow [GO-LIVE.md step 7](GO-LIVE.md#7-write-the-production-settings-on-the-server).
The example file already contains the **1 GB sizing block** at the end
(`API_HEAP_MB=192`, `PG_SHARED_BUFFERS=64MB` and so on). Leave it in place.
Those values are what make the stack fit.

### 6. Connect GitHub and deploy

Do [GO-LIVE.md step 8](GO-LIVE.md#8-connect-github-to-the-server) (secrets and
variables) and [step 9](GO-LIVE.md#9-first-deploy) (first deploy and Super
Admin). GitHub builds the images on its own machines (about 10 minutes the
first time); the droplet only downloads them.

At the end of every deploy, the log in GitHub Actions shows the memory and
disk left on the server and the memory each part uses. It warns you when
memory drops under 150 MB or the disk is 85 % full.

### 7. Backups and alerts

1. Nightly backups: [GO-LIVE.md step 11](GO-LIVE.md#11-backups). On a
   25 GB disk, download the backups now and then and keep an eye on space.
2. In DigitalOcean, **Monitoring → Create alert policy**, add two alerts for
   the droplet:
   - **Memory utilization above 90 % for 10 minutes**
   - **Disk utilization above 80 % for 5 minutes**

## Checking on it

On the server, as `deploy`, in `~/nearfeeds`:

```bash
free -m                                   # "available" should stay above 150 MB
docker stats --no-stream                  # memory used by each part, and its limit
df -h /                                   # disk use
docker system prune -af                   # frees disk taken by old images
```

If a part keeps restarting, `docker inspect nearfeeds-prod-api-1 --format '{{.State.OOMKilled}}'`
shows `true` when it ran out of memory. Raise that part's `*_MEM_LIMIT` and
heap a little in `deploy/.env.production`, or resize.

## When to upgrade

Move to the $12 droplet when any of these happen:

- The memory alert fires more than once a week, or `free -m` shows less than
  150 MB available most of the day.
- Swap use stays above 300 MB (`free -m`, the `Swap` line), which makes pages slow.
- CPU stays above 70 % for hours on the droplet's **Graphs**.
- A part restarts because it ran out of memory (see above).

## Upgrade to $12 (2 GB)

Nothing moves: same server, same IP, same data. About five minutes, with
the site down for about one of them.

1. On the droplet page: **Power → Turn off**.
2. **Resize → CPU and RAM only** (keeping the disk size means you can go back
   to $6 later), choose **Basic → Regular → $12/mo (2 GB / 1 CPU)**, then
   **Resize** and **Turn on**.
3. On the server, open `deploy/.env.production`:

   ```bash
   nano /home/deploy/nearfeeds/deploy/.env.production
   ```

   Delete the whole **1 GB block** (from `API_HEAP_MB=192` to
   `CADDY_MEM_LIMIT=80m`). The built-in defaults are sized for 2 GB.

4. In GitHub, **Actions → Deploy**, open the last green run and click
   **Re-run all jobs**. The new sizes take effect when it finishes.

Want more disk too? Choose **Disk, CPU and RAM** in step 2 (the $12 plan has
50 GB), but then you can't shrink back to $6. For 4 GB and more, see the table
in [GO-LIVE.md, Growing later](GO-LIVE.md#growing-later).

Sources: [DigitalOcean droplet pricing](https://www.digitalocean.com/pricing/droplets).
