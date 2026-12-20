def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_add_book_with_blank_optional_fields(client):
    # Open Library search sends "" when a field is missing; blanks must
    # be stored as null, not as an empty ISBN other books can match.
    response = client.post(
        "/api/library",
        json={"title": "  The Left Hand of Darkness  ", "author": "Ursula K. Le Guin",
              "isbn": "", "cover_url": "", "publisher": ""},
    )
    assert response.status_code == 201
    book = response.json()["book"]
    assert book["title"] == "The Left Hand of Darkness"
    assert book["isbn"] is None
    assert book["cover_url"] is None


def test_add_book_requires_a_title(client):
    response = client.post("/api/library", json={"title": "   "})
    assert response.status_code == 422


def test_duplicate_isbn_is_rejected(client):
    payload = {"title": "Dune", "isbn": "9780441172719"}
    assert client.post("/api/library", json=payload).status_code == 201
    assert client.post("/api/library", json=payload).status_code == 409


def test_duplicate_title_author_without_isbn_is_rejected(client):
    payload = {"title": "Piranesi", "author": "Susanna Clarke"}
    assert client.post("/api/library", json=payload).status_code == 201
    assert client.post("/api/library", json={
        "title": "piranesi", "author": "susanna clarke"}).status_code == 409
