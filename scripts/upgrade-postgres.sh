#!/bin/sh
# Restore a trusted Vocabulary Trainer backup into a new, inactive PostgreSQL volume.
set -eu

backup=${1:-}
target=${2:-vocabulary_trainer_postgres18}
if [ ! -f "$backup" ] || [ ! -s "$backup" ]; then
    echo "Provide a nonempty BACKUP_FILE from make backup." >&2
    exit 1
fi
case "$target" in
    [!a-zA-Z0-9]*|*[!a-zA-Z0-9_.-]*) echo "Invalid NEW_VOLUME name." >&2; exit 1 ;;
esac
volumes=$(docker volume ls --format '{{.Name}}')
if printf '%s\n' "$volumes" | grep -Fxq "$target"; then
    echo "Volume $target already exists. Choose an unused NEW_VOLUME." >&2
    exit 1
fi

# Keep the normal project's volume labels, but never start the app or publish a port.
compose() {
    POSTGRES_VOLUME="$target" docker compose -f docker-compose.yml "$@"
}
db() {
    compose exec -T db "$@"
}
containers=$(compose ps --all --quiet)
if [ -n "$containers" ]; then
    echo "Stop the stack with docker compose down (keep the volumes) before upgrading." >&2
    exit 1
fi
trap 'compose down' EXIT
compose up --wait --wait-timeout 90 db
db pg_restore --list < "$backup" > /dev/null
db pg_restore --no-owner --exit-on-error --single-transaction \
    -U vocabulary_trainer -d vocabulary_trainer < "$backup"
db psql -X -v ON_ERROR_STOP=1 -U vocabulary_trainer -d vocabulary_trainer \
    -c 'SELECT count(*) AS users FROM users;' \
    -c 'SELECT count(*) AS cards FROM cards;' \
    -c 'SELECT count(*) AS reviews FROM review_events;'
echo "Check these counts before setting POSTGRES_VOLUME=$target in .env."
