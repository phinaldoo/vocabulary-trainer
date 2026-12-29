#!/bin/sh
# Exercise the old mount layout, the startup guard, and a real 17 -> 18 restore.
set -eu

work=$(mktemp -d)
export COMPOSE_PROJECT_NAME="upgrade-test-$(basename "$work" | tr '[:upper:]' '[:lower:]' | tr -d .)"
source_volume=$(docker volume create)
target="${COMPOSE_PROJECT_NAME}_18"
cleanup() {
    docker rm -f "$COMPOSE_PROJECT_NAME" >/dev/null 2>&1 || true
    POSTGRES_VOLUME="$target" docker compose -f docker-compose.yml down --volumes
    docker volume rm "$source_volume" >/dev/null
    rm -f "$work/test.dump" "$work/guard.log"
    rmdir "$work"
}
trap cleanup EXIT

docker run -d --name "$COMPOSE_PROJECT_NAME" -e POSTGRES_PASSWORD=temporary \
    -v "$source_volume:/var/lib/postgresql/data" postgres:17-alpine
docker exec "$COMPOSE_PROJECT_NAME" sh -ec '
    for i in $(seq 1 60); do
        if pg_isready -h 127.0.0.1 -U postgres; then exit 0; fi
        sleep 1
    done
    exit 1'
docker exec -i "$COMPOSE_PROJECT_NAME" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE users (id integer PRIMARY KEY);
CREATE TABLE cards (id integer PRIMARY KEY);
CREATE TABLE review_events (learner integer REFERENCES users, card integer REFERENCES cards);
INSERT INTO users VALUES (42);
INSERT INTO cards VALUES (7);
INSERT INTO review_events VALUES (42, 7);
SQL
docker exec "$COMPOSE_PROJECT_NAME" pg_dump -U postgres -Fc > "$work/test.dump"
docker stop "$COMPOSE_PROJECT_NAME"
if POSTGRES_VOLUME="$source_volume" docker compose -f docker-compose.yml run \
    --rm --no-deps -T db postgres --version > "$work/guard.log" 2>&1; then
    echo "Legacy database was not blocked." >&2
    exit 1
fi
grep -F 'Legacy PostgreSQL volume' "$work/guard.log"

make upgrade-postgres BACKUP_FILE="$work/test.dump" NEW_VOLUME="$target"
if make upgrade-postgres BACKUP_FILE="$work/test.dump" NEW_VOLUME="$target"; then
    echo "Upgrade accepted an existing destination." >&2
    exit 1
fi
export POSTGRES_VOLUME="$target"
docker compose -f docker-compose.yml up --wait --wait-timeout 90 db
docker compose -f docker-compose.yml exec -T db psql -U vocabulary_trainer -At \
    -c 'SELECT learner, card FROM review_events' | grep -Fx '42|7'
