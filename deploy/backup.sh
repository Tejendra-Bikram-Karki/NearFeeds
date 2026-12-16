#!/usr/bin/env bash
# Saves a compressed copy of the database (and, with --files, the uploads) under
# ~/nearfeeds-backups and keeps the last 14 days. Run daily from cron:
#   15 2 * * * /home/deploy/nearfeeds/deploy/backup.sh --files >> /home/deploy/nearfeeds-backups/backup.log 2>&1
# Copy the backups off the server too (see docs/DEPLOYMENT.md).
set -euo pipefail

cd "$(dirname "$0")/.."
DIR="${BACKUP_DIR:-$HOME/nearfeeds-backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%F-%H%M)"
mkdir -p "$DIR"
chmod 700 "$DIR"

compose() { docker compose -f docker-compose.prod.yml --env-file deploy/.env.production "$@"; }
# The postgres container already knows its user and database name.
compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$DIR/db-$STAMP.dump"
echo "Database saved to $DIR/db-$STAMP.dump"

if [ "${1:-}" = "--files" ]; then
  docker run --rm -v nearfeeds-prod_storage-data:/data:ro -v "$DIR":/backup alpine \
    tar czf "/backup/files-$STAMP.tar.gz" -C /data .
  echo "Uploads saved to $DIR/files-$STAMP.tar.gz"
fi

find "$DIR" -name 'db-*.dump' -mtime +"$KEEP_DAYS" -delete
find "$DIR" -name 'files-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
