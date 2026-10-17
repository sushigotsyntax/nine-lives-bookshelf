🌸 Paperbloom

A personal digital library for discovering books and keeping your collection organised.

✨ Features

Book Search: Search for books using the Google Books API.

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

Google Books API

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

Prerequisites

Docker Desktop with WSL integration

Ubuntu on WSL

Git

Run the application

From the project root:

docker compose up -d --build

Check the running services:

docker compose ps

Access the application

Frontend: http://localhost:5500

API health check: http://localhost:8000/api/health

API documentation: http://localhost:8000/docs

The frontend development server must be running separately if it is not configured in Docker Compose.

Stop the application

docker compose stop

To start the stopped services again:

docker compose start

🔐 Environment Configuration

Configure local environment variables in .env and use the appropriate environment file for Docker Compose.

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