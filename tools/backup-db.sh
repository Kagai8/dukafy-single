#!/bin/sh
#
# Dump the database.
#
# Local Docker stack (default):
#   tools/backup-db.sh [output-dir]
#
# Hosted database (Render/Neon/Supabase and friends):
#   DATABASE_URL='postgres://user:pass@host/db?sslmode=require' tools/backup-db.sh [output-dir]
#
# Default output: storage/backups/app-YYYYmmdd-HHMMSS.dump
# The dump is a custom-format archive: restore it with tools/restore-db.sh.
# Copy it off the machine (and test a restore) before relying on it.

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

DB_USER=${DB_USER:-inventory}
DB_NAME=${DB_NAME:-inventory_db}
OUT_DIR=${1:-storage/backups}
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$OUT_DIR/app-$STAMP.dump"

mkdir -p "$OUT_DIR"

if [ -n "${DATABASE_URL:-}" ]; then
    echo "Dumping external database from DATABASE_URL..."
    docker run --rm postgres:18-alpine pg_dump "$DATABASE_URL" --no-owner -Fc > "$FILE"
else
    docker compose exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" --no-owner -Fc > "$FILE"
fi

echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"
