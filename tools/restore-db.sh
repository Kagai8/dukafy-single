#!/bin/sh
#
# Restore a custom-format dump.
#
# Local Docker stack:
#   docker compose stop app queue scheduler
#   RESTORE_YES=1 tools/restore-db.sh storage/backups/app-20261210-091500.dump
#   docker compose up -d
#
# Hosted database:
#   RESTORE_YES=1 DATABASE_URL='postgres://...' tools/restore-db.sh <dump-file>
#   Put the hosted app into maintenance mode or scale it to zero first; the
#   remote database has no local containers to stop.
#
# This REPLACES every table in the database. It runs inside one transaction
# (--single-transaction): a failure leaves the current data untouched.

set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

FILE=${1:-}
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
    echo "Usage: RESTORE_YES=1 tools/restore-db.sh <dump-file>" >&2
    exit 1
fi

if [ "${RESTORE_YES:-}" != "1" ]; then
    echo "Refusing: this overwrites the current database." >&2
    echo "Re-run with RESTORE_YES=1 once you are sure." >&2
    exit 1
fi

if [ -n "${DATABASE_URL:-}" ]; then
    echo "Restoring $FILE into the external database from DATABASE_URL..."
    echo "The hosted app must be stopped or in maintenance mode."
    docker run --rm -i postgres:18-alpine pg_restore -d "$DATABASE_URL" \
        --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error < "$FILE"
    echo "Restore complete. Restart or resume the hosted app."
    exit 0
fi

RUNNING=$(docker compose ps --status running --services 2>/dev/null | grep -E '^(app|queue|scheduler)$' || true)
if [ -n "$RUNNING" ]; then
    echo "Stop the app first: docker compose stop app queue scheduler" >&2
    exit 1
fi

DB_USER=${DB_USER:-inventory}
DB_NAME=${DB_NAME:-inventory_db}

echo "Restoring $FILE into $DB_NAME (this replaces existing tables)..."
docker compose exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" \
    --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error < "$FILE"

echo "Restore complete. Start the stack with: docker compose up -d"
