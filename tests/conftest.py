import os
import tempfile

# Point the app at a throwaway SQLite database before it is imported.
_fd, _path = tempfile.mkstemp(suffix=".db")
os.close(_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_path}"
# Tests exercise registration; production is invite-only by default.
os.environ["REGISTRATION_OPEN"] = "true"

import pytest
from fastapi.testclient import TestClient

from backend.app import app
from backend.database import Base, engine


@pytest.fixture()
def anon_client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def client(anon_client):
    """A client logged in as a freshly registered user."""
    response = anon_client.post(
        "/api/auth/register",
        json={"email": "sushi@example.com", "password": "correct horse battery",
              "display_name": "Sushi"},
    )
    assert response.status_code == 201
    return anon_client
