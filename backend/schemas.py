from datetime import datetime

import re

from pydantic import BaseModel, ConfigDict, field_validator


def _blank_to_none(value):
    """Trim strings and store blanks as NULL, not empty strings.

    Book search sends "" when Open Library has no ISBN/publisher/cover;
    persisting "" would make unrelated books look like ISBN matches.
    """
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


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

    _normalise_optional = field_validator(
        "isbn", "author", "cover_url", "publisher", mode="before"
    )(_blank_to_none)

    @field_validator("title", mode="before")
    @classmethod
    def _title_required(cls, value):
        value = _blank_to_none(value)
        if value is None:
            raise ValueError("Title cannot be empty.")
        return value


class UserProfileUpdate(BaseModel):
    display_name: str
    bio: str | None = None
    reading_quote: str | None = None

    _normalise_optional = field_validator(
        "bio", "reading_quote", mode="before"
    )(_blank_to_none)

    @field_validator("display_name", mode="before")
    @classmethod
    def _display_name_required(cls, value):
        value = _blank_to_none(value)
        if value is None:
            raise ValueError("Display name cannot be empty.")
        return value


class UserProfileResponse(BaseModel):
    id: int
    display_name: str
    bio: str | None = None
    reading_quote: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class RegisterRequest(BaseModel):
    email: str
    password: str
    display_name: str | None = None

    @field_validator("email", mode="before")
    @classmethod
    def _email_valid(cls, value):
        value = _blank_to_none(value)
        if value is None or not _EMAIL_RE.match(value):
            raise ValueError("Enter a valid email address.")
        return value.lower()

    @field_validator("password")
    @classmethod
    def _password_long_enough(cls, value):
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters.")
        return value

    _normalise_name = field_validator("display_name", mode="before")(_blank_to_none)


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email", mode="before")
    @classmethod
    def _email_normalised(cls, value):
        value = _blank_to_none(value)
        return value.lower() if value else value


class UserResponse(BaseModel):
    id: int
    email: str
    display_name: str

    model_config = ConfigDict(from_attributes=True)


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email", mode="before")
    @classmethod
    def _email_normalised(cls, value):
        value = _blank_to_none(value)
        return value.lower() if value else value


class ResetPasswordRequest(BaseModel):
    token: str
    password: str

    @field_validator("password")
    @classmethod
    def _password_long_enough(cls, value):
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters.")
        return value
