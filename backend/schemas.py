from datetime import datetime

from pydantic import BaseModel, ConfigDict


class BookResponse(BaseModel):
    id: int
    isbn: str | None = None
    title: str
    author: str | None = None
    cover_url: str | None = None
    publisher: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class LibraryEntryResponse(BaseModel):
    id: int
    book_id: int
    date_added: datetime
    book: BookResponse

    model_config = ConfigDict(from_attributes=True)


class AddBookRequest(BaseModel):
    isbn: str | None = None
    title: str
    author: str | None = None
    cover_url: str | None = None
    publisher: str | None = None


class UserProfileUpdate(BaseModel):
    display_name: str
    bio: str | None = None
    reading_quote: str | None = None


class UserProfileResponse(BaseModel):
    id: int
    display_name: str
    bio: str | None = None
    reading_quote: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)