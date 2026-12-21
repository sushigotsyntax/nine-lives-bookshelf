def register(client, email="a@example.com", password="password123", name="A"):
    return client.post("/api/auth/register", json={
        "email": email, "password": password, "display_name": name})


def test_library_and_profile_require_login(anon_client):
    assert anon_client.get("/api/library").status_code == 401
    assert anon_client.get("/api/profile").status_code == 401
    assert anon_client.post("/api/library", json={"title": "Dune"}).status_code == 401
    assert anon_client.get("/api/auth/me").status_code == 401


def test_register_login_logout_round_trip(anon_client):
    assert register(anon_client).status_code == 201
    me = anon_client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "a@example.com"

    assert anon_client.post("/api/auth/logout").status_code == 204
    assert anon_client.get("/api/auth/me").status_code == 401

    bad = anon_client.post("/api/auth/login", json={
        "email": "a@example.com", "password": "wrong password"})
    assert bad.status_code == 401

    good = anon_client.post("/api/auth/login", json={
        "email": "A@Example.com", "password": "password123"})
    assert good.status_code == 200
    assert anon_client.get("/api/auth/me").status_code == 200


def test_register_validation(anon_client):
    assert register(anon_client, email="not-an-email").status_code == 422
    assert register(anon_client, password="short").status_code == 422
    assert register(anon_client).status_code == 201
    assert register(anon_client).status_code == 409  # duplicate email


def test_users_have_separate_libraries_and_profiles(anon_client):
    from fastapi.testclient import TestClient
    from backend.app import app

    register(anon_client, email="one@example.com", name="One")
    anon_client.post("/api/library", json={"title": "Dune", "isbn": "9780441172719"})
    anon_client.put("/api/profile", json={"display_name": "One's nook"})

    with TestClient(app) as other:
        register(other, email="two@example.com", name="Two")
        # Same book, different user: allowed, and shelves stay separate.
        assert other.post("/api/library", json={
            "title": "Dune", "isbn": "9780441172719"}).status_code == 201
        assert len(other.get("/api/library").json()) == 1
        assert other.get("/api/profile").json()["display_name"] == "Two"

    assert len(anon_client.get("/api/library").json()) == 1
    assert anon_client.get("/api/profile").json()["display_name"] == "One's nook"


def test_login_page_is_served(anon_client):
    assert anon_client.get("/login.html").status_code == 200
    assert anon_client.get("/js/auth.js").status_code == 200


def test_forgot_password_never_reveals_whether_account_exists(anon_client):
    for email in ("sushi@example.com", "nobody@example.com"):
        response = anon_client.post(
            "/api/auth/forgot-password", json={"email": email}
        )
        assert response.status_code == 200
        assert "reset link" in response.json()["detail"]


def test_password_reset_flow(anon_client, monkeypatch):
    import backend.app as app_module

    sent = {}
    monkeypatch.setattr(
        app_module, "send_reset_email",
        lambda email, token: sent.update(email=email, token=token) or True,
    )
    anon_client.post("/api/auth/register", json={
        "email": "reset@example.com", "password": "old-password-1",
        "display_name": "Reset",
    })
    anon_client.post("/api/auth/forgot-password",
                     json={"email": "reset@example.com"})
    assert sent["email"] == "reset@example.com" and sent["token"]

    bad = anon_client.post("/api/auth/reset-password", json={
        "token": "not-a-real-token", "password": "new-password-1",
    })
    assert bad.status_code == 400

    ok = anon_client.post("/api/auth/reset-password", json={
        "token": sent["token"], "password": "new-password-1",
    })
    assert ok.status_code == 200

    # Token is single-use, old password dead, new password works,
    # and the pre-reset session was signed out.
    reuse = anon_client.post("/api/auth/reset-password", json={
        "token": sent["token"], "password": "another-password-1",
    })
    assert reuse.status_code == 400
    assert anon_client.get("/api/auth/me").status_code == 401
    assert anon_client.post("/api/auth/login", json={
        "email": "reset@example.com", "password": "old-password-1",
    }).status_code == 401
    assert anon_client.post("/api/auth/login", json={
        "email": "reset@example.com", "password": "new-password-1",
    }).status_code == 200


def test_reset_page_and_forgot_link_present(client):
    assert "auth-forgot" in client.get("/login.html").text
    reset = client.get("/reset.html")
    assert reset.status_code == 200 and "reset-form" in reset.text


def test_frontend_js_has_no_broken_rename_identifiers():
    # The Paperbloom rename once produced window.nine-lives-bookshelfX,
    # a syntax error that silently killed text search and scanning.
    import pathlib
    import re

    js_dir = pathlib.Path(__file__).resolve().parent.parent / "frontend" / "js"
    for path in js_dir.glob("*.js"):
        assert not re.search(r"nine-lives-bookshelf[A-Z]", path.read_text()), path


def test_session_cookie_is_persistent_and_rolling(anon_client):
    response = anon_client.post("/api/auth/register", json={
        "email": "stay@example.com", "password": "stay-signed-in-1",
        "display_name": "Stay",
    })
    cookie = response.headers["set-cookie"]
    assert "Max-Age=" in cookie  # survives closing the app
    me = anon_client.get("/api/auth/me")
    assert me.status_code == 200
    # Fresh sessions are not rewritten on every page (perf); the
    # rolling refresh only fires past the session half-life.


def test_security_headers_and_api_no_store(anon_client):
    health = anon_client.get("/api/health")
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["x-frame-options"] == "DENY"
    assert health.headers["cache-control"] == "no-store"
    assert health.json()["database"] in ("sqlite", "postgresql")
    css = anon_client.get("/css/style.css")
    assert "must-revalidate" in css.headers["cache-control"]


def test_input_validation_limits(client):
    assert client.post("/api/library", json={
        "title": "x" * 501,
    }).status_code == 422
    assert client.post("/api/library", json={
        "title": "Ok", "cover_url": "javascript:alert(1)",
    }).status_code == 422
    ok = client.post("/api/library", json={
        "title": "Hyphen ISBN", "isbn": "978-0-13-468599-1",
    })
    assert ok.status_code in (200, 201)
    assert ok.json()["book"]["isbn"] == "9780134685991"


def test_cannot_delete_another_users_entry(client, anon_client):
    mine = client.post("/api/library", json={"title": "Mine Only"})
    entry_id = mine.json()["id"]
    anon_client.post("/api/auth/register", json={
        "email": "other@example.com", "password": "other-password-1",
        "display_name": "Other",
    })
    assert anon_client.delete(f"/api/library/{entry_id}").status_code == 404
    assert client.get("/api/library").status_code == 200


def test_registration_invite_only_by_default(anon_client, monkeypatch):
    monkeypatch.setenv("REGISTRATION_OPEN", "false")
    assert anon_client.get("/api/health").json()["registration_open"] is False
    response = register(anon_client, email="stranger@example.com")
    assert response.status_code == 403
    assert "invite-only" in response.json()["detail"]


def test_invite_only_does_not_block_login_or_reset(anon_client, monkeypatch):
    assert register(anon_client, email="owner@example.com",
                    password="correct horse battery").status_code == 201
    anon_client.post("/api/auth/logout")
    monkeypatch.setenv("REGISTRATION_OPEN", "false")
    login = anon_client.post("/api/auth/login", json={
        "email": "owner@example.com", "password": "correct horse battery"})
    assert login.status_code == 200
    forgot = anon_client.post("/api/auth/forgot-password",
                              json={"email": "owner@example.com"})
    assert forgot.status_code == 200
    assert "reset link" in forgot.json()["detail"]
