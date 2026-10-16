from fastapi import Depends, FastAPI
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload
from fastapi import HTTPException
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