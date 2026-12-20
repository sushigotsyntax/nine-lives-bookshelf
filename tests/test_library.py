def test_library_starts_empty(client):
    response = client.get("/api/library")
    assert response.status_code == 200
    assert response.json() == []


def test_add_list_and_remove_book(client):
    created = client.post(
        "/api/library", json={"title": "Piranesi", "author": "Susanna Clarke"}
    )
    assert created.status_code == 201
    entry_id = created.json()["id"]

    entries = client.get("/api/library").json()
    assert [e["book"]["title"] for e in entries] == ["Piranesi"]

    assert client.delete(f"/api/library/{entry_id}").status_code == 204
    assert client.get("/api/library").json() == []
    assert client.delete(f"/api/library/{entry_id}").status_code == 404


def test_profile_round_trip(client):
    profile = client.get("/api/profile")
    assert profile.status_code == 200
    assert profile.json()["display_name"] == "Sushi"  # from the account

    updated = client.put(
        "/api/profile",
        json={"display_name": "Sushi's shelf", "bio": "  ", "reading_quote": "One more chapter."},
    )
    assert updated.status_code == 200
    assert updated.json()["display_name"] == "Sushi's shelf"
    assert updated.json()["bio"] is None

    assert client.get("/api/profile").json()["display_name"] == "Sushi's shelf"


def test_frontend_and_pwa_files_are_served(client):
    for path in ["/", "/search.html", "/library.html", "/profile.html",
                 "/manifest.json", "/service-worker.js"]:
        assert client.get(path).status_code == 200, path


def test_scanner_assets_are_served(client):
    search = client.get("/search.html")
    assert "cover-button" in search.text
    assert "scan-button" in search.text  # barcode stays as secondary
    assert client.get("/js/scanner.js").status_code == 200
    assert client.get("/js/vendor/html5-qrcode.min.js").status_code == 200


def test_cover_recognition_assets_are_served(client):
    assert client.get("/js/cover.js").status_code == 200


def test_shelf_tools_and_manual_add_are_present(client):
    library = client.get("/library.html").text
    assert "shelf-search" in library and "shelf-sort" in library
    assert "book-modal" in library
    search = client.get("/search.html").text
    assert "manual-add-form" in search and "cover-button" in search


def test_every_page_has_mobile_navigation(client):
    for page in ("/", "/search.html", "/library.html", "/profile.html"):
        assert "mobile-nav" in client.get(page).text, page
    css = client.get("/css/style.css").text
    assert "@media (max-width: 760px)" in css and ".mobile-nav {" in css


def test_logo_is_served_and_used(client):
    assert client.get("/assets/logo.svg").status_code == 200
    assert "assets/logo.svg" in client.get("/login.html").text
