#!/usr/bin/env bash
# Restores a backup made by deploy/backup.sh (Phase 6.7). DESTRUCTIVE: it replaces the CURRENT database
# and the CURRENT photos with the backup. The app is stopped while restoring and started again afterwards.
#
#   AGE_IDENTITY=~/keys/math-lms-backup.txt #     ./deploy/restore.sh backups/db-20261025-031500.dump.age backups/uploads-20261025-031500.tar.gz.age [--yes]
#
# Encrypted backups (.age, since 2026-10-25) need the age PRIVATE key: copy it to the server only for the restore and
# delete it afterwards. Old unencrypted .dump/.tar.gz files still restore as before. Practise first on a throwaway
# copy with deploy/restore-test.sh.
set -euo pipefail

cd "$(dirname "$0")/.."
DB_FILE="${1:?usage: restore.sh <db-*.dump> <uploads-*.tar.gz> [--yes]}"
UPLOADS_FILE="${2:?usage: restore.sh <db-*.dump> <uploads-*.tar.gz> [--yes]}"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file ${ENV_FILE:-.env.prod}"

[ -s "$DB_FILE" ] || { echo "missing or empty: $DB_FILE" >&2; exit 1; }
[ -s "$UPLOADS_FILE" ] || { echo "missing or empty: $UPLOADS_FILE" >&2; exit 1; }

# Streams a backup file as it was written: decrypted when it is an .age file.
plain() {
  case "$1" in
    *.age) age -d -i "${AGE_IDENTITY:?set AGE_IDENTITY to the age private key file to restore an encrypted backup}" "$1" ;;
    *) cat "$1" ;;
  esac
}

if [ "${3:-}" != "--yes" ]; then
  read -r -p "This REPLACES the live database and photos with $DB_FILE. Type 'restore' to continue: " answer
  [ "$answer" = "restore" ] || { echo "aborted"; exit 1; }
fi

# Before anything is stopped or deleted: both files must open with this key and be whole.
echo "checking the backup files"
plain "$DB_FILE" | $COMPOSE exec -T postgres sh -c 'pg_restore --list > /dev/null; code=$?; cat > /dev/null; exit $code' \
  || { echo "cannot read $DB_FILE (wrong key, or a damaged file) - nothing was changed" >&2; exit 1; }
plain "$UPLOADS_FILE" | tar tz > /dev/null \
  || { echo "cannot read $UPLOADS_FILE (wrong key, or a damaged file) - nothing was changed" >&2; exit 1; }

echo "stopping the app (database and cache keep running)"
# The tutor too, where it runs: it would connect again to a database that is empty or half restored.
TUTOR=$($COMPOSE --profile tutor ps --status running --services | grep -x tutor || true)
$COMPOSE --profile tutor stop frontend backend $TUTOR

echo "restoring the database"
# Emptied first, whole: a backup of an older version does not know the newer tables, and `pg_restore --clean` stops at the
# first one that points to a table it must replace. The app then brings the old schema up to date at start (Flyway).
$COMPOSE exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1' <<'SQL'
SET client_min_messages = warning;
SELECT pg_terminate_backend(pid) FROM pg_stat_activity
 WHERE datname = current_database() AND pid <> pg_backend_pid() \g /dev/null
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
SQL
# --no-owner and --no-privileges: the accounts of the old server may not exist here. The tutor's gets its rights back when
# the backend starts.
$COMPOSE exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error' < <(plain "$DB_FILE")

echo "restoring the photos"
$COMPOSE run --rm --no-deps -T --entrypoint sh backend -c 'rm -rf /app/uploads/* && tar xzf - -C /app' < <(plain "$UPLOADS_FILE")

echo "starting the app"
$COMPOSE up -d --no-build
[ -z "$TUTOR" ] || $COMPOSE --profile tutor up -d --no-build tutor   # also when COMPOSE_PROFILES does not name it
echo "done — check: $COMPOSE ps"
