import os
import threading
import time
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from pathlib import Path

from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, func, inspect, select, text, update
from sqlalchemy.orm import Session, joinedload

from backend.auth import (
    SESSION_COOKIE,
    SESSION_DAYS,
    _token_hash,
    clear_session_cookie,
    consume_reset_token,
    create_reset_token,
    create_session,
    delete_session,
    get_current_user,
    hash_password,
    send_reset_email,
    set_session_cookie,
    verify_password,
)
from backend.database import Base, engine, get_db
from backend.models import (
    Book,
    LibraryEntry,
    PasswordResetToken,  # noqa: F401 - imported so create_all makes its table
    User,
    UserProfile,
    UserSession,
)
from backend.schemas import (
    AddBookRequest,
    ForgotPasswordRequest,
    LibraryEntryResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserProfileResponse,
    UserProfileUpdate,
    UserResponse,
)


def ensure_schema() -> None:
    """Create tables, then upgrade pre-auth databases in place.

    The deployed database predates users, so library_entries and
    user_profiles may lack user_id, and library_entries may still have
    the old single-column unique constraint on book_id (which would stop
    two users owning the same book).
    """
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table in ("library_entries", "user_profiles"):
            columns = {c["name"] for c in inspector.get_columns(table)}
            if "user_id" not in columns:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN user_id BIGINT"))
        conn.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_books_isbn "
            "ON books (isbn) WHERE isbn IS NOT NULL"
        ))
        if engine.dialect.name == "postgresql":
            conn.execute(text(
                "ALTER TABLE library_entries "
                "DROP CONSTRAINT IF EXISTS library_entries_book_id_key"
            ))
            conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_library_user_book "
                "ON library_entries (user_id, book_id) WHERE user_id IS NOT NULL"
            ))


ensure_schema()


app = FastAPI(
    title="Nine Lives Bookshelf API",
    description="Your digital bookshelf: every physical book you own, remembered.",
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

from fastapi.middleware.gzip import GZipMiddleware

app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware("http")
async def security_and_cache_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src https://fonts.gstatic.com; "
        "img-src 'self' data: https://covers.openlibrary.org https://books.google.com https://books.googleusercontent.com; "
        "connect-src 'self' https://openlibrary.org https://cdn.jsdelivr.net https://www.googleapis.com; "
        "worker-src 'self' blob: https://cdn.jsdelivr.net; ""frame-ancestors 'none'; base-uri 'self'",
    )
    response.headers.setdefault(
        "Referrer-Policy", "strict-origin-when-cross-origin"
    )
    response.headers.setdefault(
        "Permissions-Policy", "camera=(self), microphone=(), geolocation=()"
    )
    if request.url.scheme == "https" or (
        request.headers.get("x-forwarded-proto") == "https"
    ):
        response.headers.setdefault(
            "Strict-Transport-Security",
            "max-age=31536000; includeSubDomains",
        )
    # Static assets: cache hard; the service worker versions the shell.
    if request.url.path.startswith(("/css/", "/js/", "/assets/")):
        response.headers.setdefault(
            "Cache-Control", "public, max-age=0, must-revalidate"
        )
    elif request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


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

def registration_open() -> bool:
    """Invite-only by default: registration opens only when the
    operator explicitly sets REGISTRATION_OPEN=true (e.g. while
    inviting someone), then closes again when it is unset."""
    return os.environ.get("REGISTRATION_OPEN", "").strip().lower() in {
        "1", "true", "yes",
    }


@app.get("/api/health")
def health_check():
    # Dialect only, never the URL: makes a missing DATABASE_URL in
    # production (silent SQLite fallback, data lost on restart)
    # visible at a glance instead of mysterious logouts.
    return {
        "status": "healthy",
        "app": "Nine Lives Bookshelf",
        "database": engine.dialect.name,
        "registration_open": registration_open(),
    }


_DUMMY_HASH = hash_password('not-a-real-password')

# Simple in-memory login throttle: 10 failures per email+IP per 15 min.
_login_failures: dict[str, list[float]] = defaultdict(list)


def _login_throttled(key: str) -> bool:
    now = time.time()
    # Prune stale keys so sprayed emails cannot grow memory unbounded.
    for stale in [k for k, v in _login_failures.items()
                  if not v or now - v[-1] >= 900]:
        _login_failures.pop(stale, None)
    _login_failures[key] = [t for t in _login_failures[key] if now - t < 900]
    return len(_login_failures[key]) >= 10


@app.post("/api/auth/register", response_model=UserResponse, status_code=201)
def register(request: RegisterRequest, req: Request, response: Response,
             db: Session = Depends(get_db)):
    if not registration_open():
        raise HTTPException(
            status_code=403,
            detail="Registration is invite-only right now.",
        )
    existing = db.scalar(select(User).where(User.email == request.email))
    if existing is not None:
        raise HTTPException(status_code=409,
                            detail="An account with this email already exists.")
    first_user = db.scalar(select(User.id).limit(1)) is None
    user = User(
        email=request.email,
        display_name=request.display_name or request.email.split("@")[0],
        password_hash=hash_password(request.password),
    )
    db.add(user)
    db.flush()
    if first_user:
        # Claim the pre-auth demo data for the first account.
        db.execute(update(LibraryEntry)
                   .where(LibraryEntry.user_id.is_(None))
                   .values(user_id=user.id))
        db.execute(update(UserProfile)
                   .where(UserProfile.user_id.is_(None))
                   .values(user_id=user.id))
    db.commit()
    db.refresh(user)
    set_session_cookie(response, req, create_session(db, user))
    return user


@app.post("/api/auth/login", response_model=UserResponse)
def login(request: LoginRequest, req: Request, response: Response,
          db: Session = Depends(get_db)):
    key = f"{request.email}:{req.client.host if req.client else ''}"
    if _login_throttled(key):
        raise HTTPException(status_code=429,
                            detail="Too many attempts. Try again in a few minutes.")
    user = db.scalar(select(User).where(User.email == request.email))
    # Always run PBKDF2, even for unknown emails, so response timing
    # does not reveal whether the account exists.
    stored = user.password_hash if user is not None else _DUMMY_HASH
    if user is None or not verify_password(request.password, stored):
        _login_failures[key].append(time.time())
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    _login_failures.pop(key, None)
    set_session_cookie(response, req, create_session(db, user))
    return user


@app.post("/api/auth/logout", status_code=204)
def logout(response: Response, db: Session = Depends(get_db),
           token: str | None = Cookie(default=None, alias=SESSION_COOKIE)):
    delete_session(db, token)
    clear_session_cookie(response)
    return None


@app.get("/api/auth/me", response_model=UserResponse)
def me(req: Request, response: Response,
       user: User = Depends(get_current_user),
       db: Session = Depends(get_db),
       token: str | None = Cookie(default=None, alias=SESSION_COOKIE)):
    # Rolling session: every visit extends sign-in, so closing the
    # app never logs you out. Only explicit logout / password reset do.
    if token:
        session = db.scalar(
            select(UserSession).where(
                UserSession.token_hash == _token_hash(token)
            )
        )
        if session is not None:
            expires = session.expires_at
            if expires.tzinfo is None:
                expires = expires.replace(tzinfo=timezone.utc)
            # Refresh at most once per half-life, not on every page.
            if expires - datetime.now(timezone.utc) < timedelta(
                days=SESSION_DAYS // 2
            ):
                session.expires_at = (
                    datetime.now(timezone.utc)
                    + timedelta(days=SESSION_DAYS)
                )
                db.commit()
                set_session_cookie(response, req, token)
    return user


_reset_requests: dict[str, list[float]] = defaultdict(list)


@app.post("/api/auth/forgot-password")
def forgot_password(request: ForgotPasswordRequest, req: Request,
                    db: Session = Depends(get_db)):
    """Always the same answer, whether or not the account exists."""
    key = f"{request.email}:{req.client.host if req.client else ''}"
    now = time.time()
    _reset_requests[key] = [t for t in _reset_requests[key] if now - t < 3600]
    if len(_reset_requests[key]) < 5:
        _reset_requests[key].append(now)
        user = db.scalar(select(User).where(User.email == request.email))
        if user is not None:
            token = create_reset_token(db, user)
            # Background: response timing must not reveal existence,
            # and a slow provider must not block the request.
            threading.Thread(
                target=send_reset_email, args=(user.email, token), daemon=True
            ).start()
    return {"detail": "If that email has an account, a reset link is on its way."}


@app.post("/api/auth/reset-password")
def reset_password(request: ResetPasswordRequest, db: Session = Depends(get_db)):
    user = consume_reset_token(db, request.token)
    if user is None:
        raise HTTPException(
            status_code=400,
            detail="This reset link is invalid or has expired. Request a new one.",
        )
    user.password_hash = hash_password(request.password)
    # A reset signs out every existing session.
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.commit()
    return {"detail": "Password updated. Log in with your new password."}


@app.get(
    "/api/library",
    response_model=list[LibraryEntryResponse],
)
def get_library(db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    statement = (
        select(LibraryEntry)
        .options(joinedload(LibraryEntry.book))
        .where(LibraryEntry.user_id == user.id)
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
    user: User = Depends(get_current_user),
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
            LibraryEntry.book_id == book.id,
            LibraryEntry.user_id == user.id,
        )
    )
    if existing_entry is None and not request.isbn:
        # No ISBN to match on: same title + author on this shelf is a duplicate.
        existing_entry = db.scalar(
            select(LibraryEntry).join(Book).where(
                LibraryEntry.user_id == user.id,
                func.lower(Book.title) == request.title.lower(),
                func.lower(func.coalesce(Book.author, ""))
                == (request.author or "").lower(),
            )
        )

    if existing_entry is not None:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="This book is already on your shelf.",
        )

    entry = LibraryEntry(book_id=book.id, user_id=user.id)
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
    user: User = Depends(get_current_user),
):
    entry = db.scalar(
        select(LibraryEntry).where(
            LibraryEntry.id == entry_id, LibraryEntry.user_id == user.id
        )
    )

    if entry is None:
        raise HTTPException(
            status_code=404,
            detail="This book is not in your library.",
        )

    db.delete(entry)
    db.commit()

    return None

@app.get(
    "/api/profile",
    response_model=UserProfileResponse,
)
def get_profile(db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    profile = db.scalar(
        select(UserProfile).where(UserProfile.user_id == user.id)
    )

    if profile is None:
        profile = UserProfile(
            user_id=user.id,
            display_name=user.display_name,
            bio="A digital shelf for the physical books I own.",
            reading_quote="Every book here is mine.",
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)

    return profile


@app.put(
    "/api/profile",
    response_model=UserProfileResponse,
)
def update_profile(
    request: UserProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not request.display_name.strip():
        raise HTTPException(
            status_code=422,
            detail="Display name cannot be empty.",
        )

    profile = db.scalar(
        select(UserProfile).where(UserProfile.user_id == user.id)
    )

    if profile is None:
        profile = UserProfile(user_id=user.id)
        db.add(profile)

    profile.display_name = request.display_name.strip()
    profile.bio = request.bio.strip() if request.bio else None
    profile.reading_quote = (
        request.reading_quote.strip()
        if request.reading_quote
        else None
    )

    db.commit()
    db.refresh(profile)

    return profile

@app.get("/manifest.json", include_in_schema=False)
def serve_manifest():
    return FileResponse(
        FRONTEND_DIR / "manifest.json", media_type="application/manifest+json"
    )


@app.get("/service-worker.js", include_in_schema=False)
def serve_service_worker():
    return FileResponse(
        FRONTEND_DIR / "service-worker.js", media_type="text/javascript"
    )


@app.get("/", include_in_schema=False)
def serve_frontend():
    return FileResponse(FRONTEND_DIR / "index.html")

@app.get("/index.html", include_in_schema=False)
def index_page():
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/{page_name}.html", include_in_schema=False)
def serve_frontend_page(page_name: str):
    allowed_pages = {"search", "library", "profile", "login", "reset"}

    if page_name not in allowed_pages:
        raise HTTPException(status_code=404, detail="Page not found")

    return FileResponse(FRONTEND_DIR / f"{page_name}.html")