# Vocabulary Trainer

A self-hosted flashcard app for any language pair. Share decks with a group while each learner keeps their own review schedule, favorites, and progress.

![Dashboard showing 12 cards due in Everyday Spanish, a 14-day streak, and a week of reviews.](docs/screenshots/readme/dashboard.png)

Built with React, FastAPI, and PostgreSQL. Available in English, German, Spanish, Hindi, and Simplified Chinese.

## Features

- Study one or more sections in either direction, or mix both directions.
- Type an answer or reveal the card and rate how well you knew it.
- Follow a spaced repetition schedule, practice at random, or focus on difficult words and recent mistakes.
- Search the vocabulary list and track accuracy, streaks, and progress by section.
- Create and publish shared decks in Admin, import [JSON decks](docs/deck-format.md), or upload [Latin verbs from CSV](docs/deck-format.md#latin-verb-csv).

<details>
<summary>See progress and mobile study screens</summary>

![Progress for Everyday Spanish showing accuracy, mastery, and a breakdown by section.](docs/screenshots/readme/progress.png)

<img src="docs/screenshots/readme/study-setup-mobile.png" width="340" alt="Selecting Around town and Food and drink for a mobile study session.">
<img src="docs/screenshots/readme/review-mobile.png" width="340" alt="Reviewing the translation of la panadería in dark mode on a phone.">

Screenshots use fictional study data.

</details>

## Quick start

> [!IMPORTANT]
> **Upgrading from PostgreSQL 17?** Follow the [database upgrade guide](docs/postgres-upgrade.md) before updating. Fresh installations use PostgreSQL 18.

With Docker and Compose v2 installed, clone the repository and copy the [example settings](.env.example).

```bash
git clone https://github.com/phinaldoo/vocabulary-trainer.git
cd vocabulary-trainer
cp .env.example .env
```

Set `POSTGRES_PASSWORD` in `.env` to a long random value before the first start. **The first account becomes the administrator.** Register before making the instance public.

```bash
docker compose up --build --wait
```

1. Open [localhost:3000](http://localhost:3000) and register.
2. A new installation starts empty. In **Admin → Import deck**, choose [examples/synthetic-demo.json](examples/synthetic-demo.json) and select **Validate and import**.
3. Select **Publish** on the draft, then open **Learn** to try the two demo cards.

## Running your instance

| Task | Command |
| --- | --- |
| Follow logs | `make logs` |
| Stop and keep the database | `docker compose down` |
| Back up the database to `backups/` | `make backup` |
| Restore a backup (replaces current data) | `make restore BACKUP_FILE=backups/your-file.dump CONFIRM=restore` |
| Promote an existing account | `docker compose exec backend python -m app.admin promote admin@example.com` |

For production, serve HTTPS through a reverse proxy, keep PostgreSQL private, and test restores regularly. Set `ENVIRONMENT=production` and `COOKIE_SECURE=true` in `.env`. Use the exact HTTPS origin for `ALLOWED_ORIGINS` and your hostnames for `ALLOWED_HOSTS`.

## Development

Run `make test`, `make lint`, and `make build` with Docker. See [local development](docs/development.md) to run the API and frontend directly.

## License

The [MIT License](LICENSE) covers the software. See the [third-party notices](THIRD_PARTY_NOTICES.md). Only publish decks you have permission to share.
