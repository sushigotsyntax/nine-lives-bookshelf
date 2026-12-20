🌸 Paperbloom

A personal digital library for discovering books and keeping your collection organised.

✨ Features

Book Search: Search for books using the Open Library API.

Personal Library: Add books to your library with their titles, authors, and cover images.

Library Dashboard: View your saved books in the Paperbloom interface.

Persistent Storage: Store book and library data in PostgreSQL.

Containerised Setup: Run the backend and database using Docker Compose.

Progressive Web App: Includes the foundations for an installable web experience.

🛠️ Tech Stack

Component

Technology

Frontend

HTML, CSS, JavaScript

Backend

Python, FastAPI

ORM

SQLAlchemy

Database

PostgreSQL

Containers

Docker, Docker Compose

Book Search

Open Library API

📁 Project Structure

paperbloom/
├── backend/
│   ├── app.py
│   ├── database.py
│   ├── models.py
│   ├── schemas.py
│   ├── requirements.txt
│   └── Dockerfile
├── database/
│   └── schema.sql
├── frontend/
│   ├── index.html
│   ├── library.html
│   ├── search.html
│   ├── css/
│   └── js/
├── tests/
├── compose.yaml
├── .env
├── .env.example
├── .gitignore
└── README.md

The structure above is a high-level overview; individual files may vary as the project evolves.

🚀 Local Development

Option A — no setup (SQLite fallback)

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.app:app --reload --port 8000
```

With no `.env`, Paperbloom uses a local `paperbloom.db` SQLite file.
Open http://localhost:8000 — the backend serves the frontend, so there
is no separate frontend server to run.

Option B — Docker Compose (PostgreSQL)

```bash
cp .env.docker.example .env.docker   # then edit the password
docker compose up -d --build
docker compose ps
```

Frontend + API: http://localhost:8000
API health check: http://localhost:8000/api/health
API documentation: http://localhost:8000/docs

Stop with `docker compose stop`; start again with `docker compose start`.

Tests

```bash
pip install -r backend/requirements.txt -r backend/requirements-dev.txt
pytest
```

🔐 Environment Configuration

Copy `.env.example` to `.env` for local PostgreSQL, or `.env.docker.example` to `.env.docker` for Docker Compose. `DATABASE_URL` accepts `postgresql+psycopg://…` (plain `postgres://` / `postgresql://` URLs from hosting platforms are normalised automatically).

Never commit passwords, database credentials, or API secrets.

Keep .env files containing real credentials out of Git.

Use .env.example to document the required variable names with placeholder values.

🗄️ Database

Paperbloom uses PostgreSQL for persistent storage.

The current data model includes:

Books: Book metadata, including title, author, ISBN, cover URL, and publisher.

Library Entries: References to saved books, including the date added.

Docker Compose configures a persistent database volume so book records can survive container restarts.

🗺️ Roadmap

Core library interface

FastAPI backend

PostgreSQL integration

Docker-based backend and database

Complete deployment documentation

Deploy a small private beta

Expand library features in later phases

📌 Project Status

Paperbloom is under active development. Features, architecture, and deployment configuration may change as the project progresses.