# Upgrading PostgreSQL 17 to 18

Fresh installations can start normally. Existing installations using the
standard Compose database need a maintenance window, free space for a backup
and a second data volume, and the original deployment settings. PostgreSQL 18
uses a [versioned data directory](https://github.com/docker-library/postgres/pull/1259)
under `/var/lib/postgresql`. Changing the mount alone cannot upgrade a 17
cluster. The new service refuses to start on the old volume.

This procedure uses a [logical backup and restore](https://www.postgresql.org/docs/18/upgrading.html)
of the application database. It assumes the standard single database and role.
If you added roles, other databases, extensions or tablespaces, plan their
migration separately. Only restore trusted dumps.

## Back up on version 17

1. Keep the installation offline to users until you finish verification.
   Save the current Git revision and a private copy of your `.env`. Stop
   any application processes running outside Compose.
2. With the **old** Compose file, stop writers, record the counts, and create
   a new backup. Choose a different filename if this one already exists.

   ```sh
   docker compose stop frontend backend migrate
   docker compose up --wait db
   docker compose exec -T db psql -U vocabulary_trainer -d vocabulary_trainer \
     -c 'SELECT count(*) FROM users' -c 'SELECT count(*) FROM cards' \
     -c 'SELECT count(*) FROM review_events'
   make backup BACKUP_FILE=backups/before-pg18.dump
   docker compose down
   ```

3. Copy the dump to safe storage. Keep the old volume. Never use
   `docker compose down --volumes` or `make clean-db` during this process.

If you already pulled the new version and hit the startup guard, run
`docker compose down`, return to the previously deployed revision, and
perform the backup there. The last standard Compose file before the upgrade
is available at Git revision `089a6fa`.

## Restore on version 18

1. Update the checkout and keep the original password and other deployment
   settings. From the repository root, run

   ```sh
   make upgrade-postgres BACKUP_FILE=backups/before-pg18.dump
   ```

   The command requires a stopped stack and an unused destination. It starts
   only the database, checks the archive, restores in a single transaction,
   prints counts, and stops the temporary service. The default destination is
   `vocabulary_trainer_postgres18`. Use `NEW_VOLUME=another_unused_name` to
   choose another. If the command fails, leave the target inactive and
   retry with a fresh name after addressing the error.
2. Check that the command succeeded and the counts match. Set the exact
   destination name in your deployment's `.env` and retain it across updates.

   ```dotenv
   POSTGRES_VOLUME=vocabulary_trainer_postgres18
   ```

3. Run `docker compose up --build --wait`. Confirm that you can sign in,
   see the existing decks, and see your learning progress. Create a fresh
   backup with `make backup` before reopening access.

## Roll back before reopening access

Run `docker compose down`, restore the previous checkout and original
environment, then run `docker compose up --build --wait`. The original
PostgreSQL 17 volume remains available. Any changes made on 18 stay in the
new volume. If writes have resumed, preserve a backup of 18 and reconcile
those changes before rolling back.
