#!/usr/bin/env bash
# Updates NearFeeds on the server to the images GitHub Actions built.
# GitHub Actions copies this folder to the server and runs it; you can also run
# it by hand to roll back:  IMAGE_REGISTRY=ghcr.io/<owner>/<repo> ./deploy/deploy.sh <commit sha>
#
# Reads a GitHub token for ghcr.io on stdin when one is piped in (private images).
set -euo pipefail

TAG="${1:?usage: deploy.sh <image tag>}"
cd "$(dirname "$0")/.."

: "${IMAGE_REGISTRY:?set IMAGE_REGISTRY, for example ghcr.io/owner/repo}"
export IMAGE_REGISTRY IMAGE_TAG="$TAG"
compose() { docker compose -f docker-compose.prod.yml --env-file deploy/.env.production "$@"; }

# Memory and disk after a release, with a warning when either is running short.
report_resources() {
  local mem_avail disk_use
  mem_avail="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
  disk_use="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
  echo "==> Memory available: ${mem_avail} MB, disk used: ${disk_use}%"
  docker stats --no-stream --format '    {{.Name}}: {{.MemUsage}}' 2>/dev/null || true
  if [ "$mem_avail" -lt 150 ]; then
    echo "WARNING: under 150 MB of memory left. Consider resizing the server (docs/HOSTING-1GB.md)." >&2
  fi
  if [ "$disk_use" -ge 85 ]; then
    echo "WARNING: the disk is ${disk_use}% full. Run: docker system prune -af" >&2
  fi
}

if [ ! -f deploy/.env.production ]; then
  echo "deploy/.env.production is missing. Create it from deploy/.env.production.example first." >&2
  exit 1
fi

if [ ! -t 0 ]; then
  token="$(cat)"
  if [ -n "$token" ]; then
    printf '%s' "$token" | docker login ghcr.io -u deploy --password-stdin >/dev/null
  fi
fi

echo "==> Pulling images for $TAG"
compose pull migrate api worker web

# A database copy before migrations run, so a bad release can be undone.
if compose ps --status running postgres | grep -q postgres; then
  echo "==> Backing up the database"
  ./deploy/backup.sh
fi

echo "==> Starting the new release"
compose up -d --no-build --remove-orphans

echo "==> Waiting for the API to report ready"
# /health/ready answers 200 while the database and Redis are reachable (its body
# is {"data":{"status":"ok"|"degraded"}}) and 503 when one is down.
for _ in $(seq 1 60); do
  if compose exec -T api node -e "fetch('http://127.0.0.1:4000/api/v1/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; then
    echo "$TAG" > deploy/.current-release
    # Old releases stay on ghcr.io, so a rollback can pull them again. Keeping
    # only two days of them here leaves room on a 25 GB disk.
    docker image prune -af --filter "until=48h" >/dev/null || true
    docker logout ghcr.io >/dev/null 2>&1 || true
    echo "==> NearFeeds $TAG is live"
    report_resources
    exit 0
  fi
  sleep 5
done

docker logout ghcr.io >/dev/null 2>&1 || true
echo "The API did not become ready in 5 minutes. Recent logs:" >&2
compose logs --tail 80 migrate api worker web >&2
exit 1
