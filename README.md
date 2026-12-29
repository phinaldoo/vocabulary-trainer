# Vocabulary Trainer

Vocabulary Trainer is a self-hosted vocabulary learning app with one catalogue managed by
administrators and independent learning progress for every user. Decks can use
any two languages or, more generally, any prompt/answer pair. No vocabulary is
hardcoded into the application.

The interface supports English, Simplified Chinese, Hindi, Spanish, and German.
Anonymous visitors use their browser's preferred supported language. Each
account stores its own interface language; existing accounts initialize it on
their first login and can change it at any time in Settings. The content model,
language tags, answer aliases, sections, study directions, and matching
profiles remain deck-specific and independent from the interface language.

## What it includes

- centrally managed shared decks, sections, and cards;
- draft, published, and archived deck states;
- an administrator UI for managing users, editing content, and importing JSON manifests;
- forward, reverse, and mixed study directions;
- typing and self-assessment modes with spaced repetition;
- per-user progress, favorites, editable name and login email, settings, sessions, and review history;
- automatic browser-language detection with a persistent per-account override;
- system, light, and dark appearance across the app, with a choice saved on each device;
- frozen study-session content, so an administrator edit cannot change an
  answer halfway through a learner's session;
- transactional, versioned, idempotent imports with stable content IDs;
- FastAPI, React, PostgreSQL, Alembic, and a Docker Compose deployment.

## Start locally

Docker Desktop with Docker Compose is the only runtime prerequisite.

**Upgrading an existing PostgreSQL 17 installation?** Follow the
[database upgrade guide](docs/postgres-upgrade.md) before starting this version.
Fresh installations use PostgreSQL 18 directly.

```bash
docker compose up --build -d
```

Open <http://localhost:3000>. The first registered account automatically becomes
an administrator. A fresh installation intentionally has no deck; the **Admin**
navigation item lets that account:

1. view all accounts and promote trusted users to administrators;
2. create a draft deck;
3. add optional sections and cards, or import a complete JSON manifest;
4. publish the deck for every user.

The command-line role tool remains available for administrative recovery:

```bash
docker compose exec backend python -m app.admin promote admin@example.com
```

For a quick trial, import `examples/synthetic-demo.json` in the admin UI. New
imports stay in draft until an administrator publishes them.

```text
Admin edits one shared catalogue
              |
        published decks
       /       |       \
   user A    user B    user C
  progress   progress  progress
```

Existing installations of the former Latin-only version are migrated without
discarding their catalogue, accounts, favorites, progress, or study history.
The former vocabulary becomes a published `Latin – German` deck. Fresh installs
do not receive that deck.

## Deck imports

The manifest format is documented in [docs/deck-format.md](docs/deck-format.md).
Every deck records its own side labels, BCP 47-style language tags, matching
profiles, sections, answer aliases, license, attribution, and arbitrary card
metadata.

Stable deck, section, and card keys are important: they let a newer manifest
update the shared catalogue while keeping every user's progress attached to the
same cards. Removed cards are archived instead of deleted.

Only redistribute vocabulary you are licensed to share. The MIT license in this
repository covers the software; a deck's content license belongs in its own
manifest. The included two-card example contains generated nonce strings and
does not require a separate content license.

An installation may also bundle bootstrap manifests in `data/decks/` before
building. The startup job imports a slug only if it is not already present, so a
restart never overwrites later administrator edits.

## Architecture

- `frontend/`: React, TypeScript, and Vite, served by nginx;
- `backend/`: FastAPI, SQLAlchemy, Alembic, and server-side sessions;
- `db`: PostgreSQL in a persistent Docker volume;
- nginx serves the frontend and proxies `/api/*` under the same origin.

Vocabulary Trainer does not require an OpenAI API key or an external hosted service.

## Development

To run the database while developing the two applications directly:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
```

Backend (Python 3.12):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

Frontend (Node.js 22 or newer):

```bash
cd frontend
npm ci
npm run dev
```

Vite proxies `/api` to `http://localhost:8000` during development. Copy
`.env.example` to `.env` before changing local defaults; the database passwords
and ports in both sets of variables must match.

## Tests and checks

```bash
make test
make lint
make build
```

GitHub Actions runs on every pull request, pushes to `main`, and manual dispatches:

- **Backend checks**: Python 3.12, Ruff, and pytest.
- **Frontend checks**: Node.js 22, oxlint, Vitest, TypeScript, and the Vite production build.
- **Docker smoke test**: builds and starts the production Compose stack, applies
  migrations against PostgreSQL, waits for healthy services, and checks the
  frontend and nginx-proxied API. Failed runs print container logs.

No repository secrets are needed. Actions are pinned to commit hashes, dependency
downloads are cached, and superseded runs are cancelled. To enforce CI before
merging, configure a GitHub branch ruleset for `main` requiring **Backend checks**,
**Frontend checks**, and **Docker smoke test**.

Dependabot opens weekly updates for Python, npm, GitHub Actions, Docker base
images, and Compose images. Python and npm minor/patch updates are grouped;
major updates remain separate for review.

The automated tests cover administrator authorization, shared catalogue
visibility, per-user isolation, deck/section scoping, both study modes, answer
matching, scheduler behavior, session snapshots, review idempotency, import
conflicts, account profile updates, and account deletion.

Appearance follows the device's color scheme by default, including changes while
the app is open. Choose **System**, **Light**, or **Dark** in Settings or on the
welcome and sign-in pages. The choice is saved in this browser and applied before
the app renders. In flashcard practice, Space or Enter turns the card without
selecting a rating; use the arrow keys, 1/2, or deliberately focus/click a rating
to record whether you knew it.

## Backup and restore

Create and validate a PostgreSQL backup in the ignored `backups/` directory:

```bash
make backup
```

Restore only with explicit confirmation:

```bash
make restore BACKUP_FILE=backups/vocabulary-trainer-YYYYMMDD-HHMMSS.dump CONFIRM=restore
```

To remove the local database, including all accounts, catalogue content, and
progress:

```bash
make clean-db CONFIRM=delete-all-local-data
```

`docker compose down` alone keeps the database volume. Its name defaults to
`vocabulary_trainer_postgres`. After a major upgrade, keep the restored
`POSTGRES_VOLUME` setting in `.env` with the deployment configuration.

## Production checklist

- Set a long random `POSTGRES_PASSWORD` before the first database start.
- Set `ENVIRONMENT=production`, `COOKIE_SECURE=true`, the exact HTTPS origin in
  `ALLOWED_ORIGINS`, and the real host names in `ALLOWED_HOSTS`.
- Terminate TLS at a reverse proxy that replaces untrusted forwarding headers.
- Keep PostgreSQL private, back it up regularly, and test restore procedures.
- Register the installation owner first: the first account becomes an
  administrator, and all later registrations start as learners.
- Grant additional administrator access deliberately from the Admin area.
- Review each deck's license and attribution before publishing it.

## License

Vocabulary Trainer's source code is available under the [MIT License](LICENSE). See
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for included third-party
notices.

### Random vocabulary practice

In the learning setup, choose **All sections** to mix vocabulary across chapters in
one deck, or toggle individual sections to practice any combination. The selection is saved
for your next session and restored when you resume or repeat a session. Selecting
**All sections** or deselecting the last selected section resets the filter. Under **Card selection**, choose:

- **Due and new cards**: the existing schedule, followed by unseen cards.
- **Fully random**: every active card in the selection has an equal chance,
  including cards that are not due yet.
- **Adaptive random**: new and difficult cards appear more often, while repeatedly
  correct cards appear less often. Every card retains a chance of being selected.

Random sessions sample without replacement, up to the requested count. Adaptive
weights use your saved progress per translation direction: 8 for the last answer
rated Again/incorrect, 6 for Hard, 4 for unseen cards, and `max(0.25, 4 / (1 +
repetitions))` for successful cards. Mixed direction considers both directions and
favors the weaker one. Answers update the same learning progress as scheduled
practice; subsequent sessions use the updated weights. Resuming a session preserves
its original selection and order. The API accepts `selection_mode` as `scheduled`
(default), `random`, or `adaptive` on `POST /api/v1/study-sessions`.

The study API accepts `section_ids` as an array of section UUIDs; an empty array
means all sections. IDs are deduplicated and must belong to the published deck
and active sections. The legacy `section_id` remains supported. Conflicting
singular and plural selections are rejected. Session responses include
`section_ids` and `section_titles`. Apply `alembic upgrade head` when upgrading.

### All vocabulary

The catalogue offers cards and a sortable list, with search and section/status filters.
Sorting applies to the entire selection before pagination: either language, chapter,
gender, part of speech, both additional information fields, difficulty, or learning status.
The view, filters, sorting, and current page are preserved in the URL.

Each learner can set a word's difficulty to Automatic, Easy, Normal, or Hard in either
view or the detail dialog. This personal setting does not create a review or change
another learner's progress. Adaptive random practice multiplies the normal weight by
0.5 / 1 / 2 for Easy / Normal / Hard; Automatic uses review history alone. Fully random
practice stays uniform. Apply `alembic upgrade head` to create the preference table.

The chosen selection mode is saved with your account when you start a session and
can also be changed in Settings. The dashboard's **Random practice · all chapters**
shortcut opens fully random practice across the current deck, independent of a
previous chapter filter. Explicit study links override the saved mode. Uniform
random practice samples directly from all eligible cards, then stores that shuffled
selection so resuming cannot silently reorder a session.

### Repeat mistakes

Scheduled practice starts with the learner's last incorrect/Again answers, including
ones whose ten-minute interval has not elapsed, before due and unseen cards. Select
**Mistakes only** to practice just those words, or use **Repeat mistakes** after a
session. Both paths respect the chosen deck, chapters and translation direction;
a vocabulary appears at most once per session. A subsequent correct/Good answer
(including an explicitly accepted typing answer) removes it from the mistake queue.
Fully random and adaptive random keep their own sampling rules.

### Reset learning progress

Settings offers **Reset progress…** separately from account deletion. Choose a deck
or all decks, enter your password and confirm the scope. This removes only your
progress, review statistics, learning sessions and personal difficulty preferences
in that scope. Your login, profile, favorites, settings and shared vocabulary remain.
Other users are unaffected. Old learning sessions become invalid, including pending
review retries. Reset and learning writes use the same per-user PostgreSQL lock so
a concurrent review cannot restore progress after the reset completes.

To verify reset/review transaction ordering on PostgreSQL, migrate a dedicated test
database, set `TEST_POSTGRES_URL` to its SQLAlchemy async URL, and run
`pytest tests/test_progress_reset_postgres.py`. This optional test creates and removes
its own test account/deck and is skipped when that variable is absent.

### Special verbs

Open **Special verbs** (`/verben`) to browse and practice Latin principal parts.
Administrators can upload a CSV on this page, review validation errors and a
preview, then **Import and publish** the collection for all learners. Each learner
has their own progress, including separate forward and reverse reviews.

Special verbs have their own practice, vocabulary list, and progress routes under
`/verben`. Ordinary deck selectors and dashboards exclude these collections.
Starting a verb session preserves the learner's ordinary deck, chapter selection,
question direction, input mode, and card-selection preference. Existing verb
practice links redirect to the dedicated mode.

Run `alembic upgrade head` when upgrading. The data migration repairs preferences
previously overwritten by verb sessions using the latest ordinary session on a
published deck. Without that history, it selects the first published ordinary deck
and all chapters. Vocabulary, verb collections, and learning progress are preserved.
The catalogue API defaults to ordinary decks; use `GET /api/v1/decks?kind=special_verbs`
for verb collections or `?kind=all` for administrative selectors.

Use five columns in this order: **infinitive; first-person present; first-person
perfect; supine/fourth form; German meaning**. The importer accepts UTF-8 (including
BOM) and Windows-1252 files, semicolon/tab separators or properly quoted comma CSV,
an optional column header, blank rows, and single-cell conjugation/perfect headings
such as `Verben der a-Konjugaton` and `u-Perfekt`. Repeated group headings are merged.
Use `-` for an unavailable perfect or fourth form. Uploads are limited to 1 MB and
2,000 verbs. Invalid rows prevent the entire import; errors include line numbers.
Identical duplicate rows are skipped, while conflicting duplicate infinitives must
be resolved before importing.

Choose **Latin → German**, **German → Latin forms**, or **Mixed**, then use the
existing typing or reveal practice, section selection, scheduled/random/adaptive
practice, and mistake repetition. Latin answers require all listed forms in order;
commas, parentheses and missing-form dashes may be omitted. Parenthesized forms
still have to be supplied. German answers use the existing checker, which expects
all listed meanings. Source spellings are preserved without automatic corrections.

Repeated uploads of the same normalized content reuse the existing collection and
preserve its title, edits, publication status, and all progress. Changed CSV content
creates a separate collection; edit or archive existing collections through Admin.
These collections use the `latin-principal-parts-v1` front matcher, which identifies
them on the Special verbs page.
