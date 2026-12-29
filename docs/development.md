# Local development

Use Python 3.12 and Node.js 22.13 or later. Run PostgreSQL in Docker and start the API and frontend in separate terminals from the repository root.

Copy [`.env.example`](../.env.example) to `.env` if needed. Set `DATABASE_PASSWORD` to the same value as `POSTGRES_PASSWORD` and `DATABASE_PORT` to the same port as `DB_PORT`. This setup shares the Compose database volume. Stop the full stack before switching to local development.

## Database and API

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait db
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

## Frontend

```bash
cd frontend
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Vite proxies `/api` to `http://localhost:8000`.

## Checks

The [CI workflow](../.github/workflows/ci.yml) runs backend and frontend checks and a Compose smoke test. To also test concurrent progress resets and reviews, migrate a dedicated test database, set `TEST_POSTGRES_URL` to its SQLAlchemy async URL, and run `pytest tests/test_progress_reset_postgres.py` from `backend/`. The test skips when the variable is unset.
