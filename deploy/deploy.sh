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
for _ in $(seq 1 60); do
  if compose exec -T api node -e "fetch('http://127.0.0.1:4000/api/v1/health/ready').then(r=>r.json()).then(b=>process.exit(b.status==='ok'?0:1),()=>process.exit(1))" 2>/dev/null; then
    echo "$TAG" > deploy/.current-release
    docker image prune -f --filter "until=168h" >/dev/null || true
    docker logout ghcr.io >/dev/null 2>&1 || true
    echo "==> NearFeeds $TAG is live"
    exit 0
  fi
  sleep 5
done

docker logout ghcr.io >/dev/null 2>&1 || true
echo "The API did not become ready in 5 minutes. Recent logs:" >&2
compose logs --tail 80 migrate api worker web >&2
exit 1
