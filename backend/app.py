import os
from pathlib import Path
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi import Depends, FastAPI
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from backend.models import Book
from backend.schemas import AddBookRequest
from backend.database import get_db
from backend.models import LibraryEntry
from backend.schemas import LibraryEntryResponse


app = FastAPI(
    title="Paperbloom API",
    description="Your personal physical book library.",
    version="0.1.0",
)

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app.mount(
    "/css",
    StaticFiles(directory=FRONTEND_DIR / "css"),
    name="css",
)

app.mount(
    "/js",
    StaticFiles(directory=FRONTEND_DIR / "js"),
    name="js",
)

app.mount(
    "/assets",
    StaticFiles(directory=FRONTEND_DIR / "assets"),
    name="assets",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://127.0.0.1:5500",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
def health_check():
    return {"status": "healthy", "app": "Paperbloom"}


@app.get(
    "/api/library",
    response_model=list[LibraryEntryResponse],
)
def get_library(db: Session = Depends(get_db)):
    statement = (
        select(LibraryEntry)
        .options(joinedload(LibraryEntry.book))
        .order_by(LibraryEntry.date_added.desc())
    )

    return db.scalars(statement).all()

@app.post(
    "/api/library",
    response_model=LibraryEntryResponse,
    status_code=201,
)
def add_book(
    request: AddBookRequest,
    db: Session = Depends(get_db),
):
    # Reuse an existing book if its ISBN matches.
    book = None

    if request.isbn:
        book = db.scalar(
            select(Book).where(Book.isbn == request.isbn)
        )

    # Otherwise, create a new book record.
    if book is None:
        book = Book(
            isbn=request.isbn,
            title=request.title,
            author=request.author,
            cover_url=request.cover_url,
            publisher=request.publisher,
        )
        db.add(book)
        db.flush()

    # Avoid adding the same book to the library twice.
    existing_entry = db.scalar(
        select(LibraryEntry).where(
            LibraryEntry.book_id == book.id
        )
    )

    if existing_entry is not None:
        raise HTTPException(
            status_code=409,
            detail="This book is already in your library.",
        )

    entry = LibraryEntry(book_id=book.id)
    db.add(entry)
    db.commit()
    db.refresh(entry)

    return db.scalar(
        select(LibraryEntry)
        .options(joinedload(LibraryEntry.book))
        .where(LibraryEntry.id == entry.id)
    )

@app.delete("/api/library/{entry_id}", status_code=204)
def remove_book(
    entry_id: int,
    db: Session = Depends(get_db),
):
    entry = db.get(LibraryEntry, entry_id)

    if entry is None:
        raise HTTPException(
            status_code=404,
            detail="This book is not in your library.",
        )

    db.delete(entry)
    db.commit()

    return None

@app.get("/", include_in_schema=False)
def serve_frontend():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/{page_name}.html", include_in_schema=False)
def serve_frontend_page(page_name: str):
    allowed_pages = {"search", "library", "profile"}

    if page_name not in allowed_pages:
        raise HTTPException(status_code=404, detail="Page not found")

    return FileResponse(FRONTEND_DIR / f"{page_name}.html")