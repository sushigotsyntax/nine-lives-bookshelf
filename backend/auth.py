"""Authentication: password hashing and server-side sessions.

Stdlib only (hashlib.pbkdf2_hmac + secrets) so no new dependencies.
Passwords are never stored; session cookies hold a random token whose
SHA-256 hash is what the database keeps, so a database leak does not
hand out usable sessions.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Cookie, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import User, UserSession

SESSION_COOKIE = "nlb_session"
SESSION_DAYS = 30
_PBKDF2_ITERATIONS = 600_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt, _PBKDF2_ITERATIONS
    )
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _algo, iterations, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), int(iterations)
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest.hex(), digest_hex)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=_token_hash(token),
            expires_at=datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS),
        )
    )
    db.commit()
    return token


def delete_session(db: Session, token: str | None) -> None:
    if not token:
        return
    session = db.scalar(
        select(UserSession).where(UserSession.token_hash == _token_hash(token))
    )
    if session is not None:
        db.delete(session)
        db.commit()


def set_session_cookie(response: Response, request: Request, token: str) -> None:
    secure = (
        request.url.scheme == "https"
        or request.headers.get("x-forwarded-proto") == "https"
    )
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_DAYS * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
        secure=secure,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")


def get_current_user(
    db: Session = Depends(get_db),
    token: str | None = Cookie(default=None, alias=SESSION_COOKIE),
) -> User:
    if token:
        session = db.scalar(
            select(UserSession).where(
                UserSession.token_hash == _token_hash(token)
            )
        )
        if session is not None:
            expires = session.expires_at
            if expires.tzinfo is None:  # SQLite returns naive datetimes
                expires = expires.replace(tzinfo=timezone.utc)
            if expires > datetime.now(timezone.utc):
                user = db.get(User, session.user_id)
                if user is not None:
                    return user
    raise HTTPException(status_code=401, detail="Please log in.")


# --- Password reset -------------------------------------------------------
# Tokens follow the session pattern: random value emailed to the user,
# only its SHA-256 hash stored, single use, one-hour expiry.

RESET_TOKEN_HOURS = 1


def create_reset_token(db: Session, user: User) -> str:
    from backend.models import PasswordResetToken

    token = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=_token_hash(token),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=RESET_TOKEN_HOURS),
        )
    )
    db.commit()
    return token


def consume_reset_token(db: Session, token: str):
    """Return the user for a valid unused token, marking it used."""
    from backend.models import PasswordResetToken

    row = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == _token_hash(token)
        )
    )
    if row is None or row.used_at is not None:
        return None
    expires = row.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        return None
    row.used_at = datetime.now(timezone.utc)
    db.commit()
    return db.get(User, row.user_id)


def send_reset_email(email: str, token: str) -> bool:
    """Send the reset link via Resend when configured.

    Without RESEND_API_KEY the link is logged server-side only, so local
    development still works and production fails safe (no fake success
    is claimed to the user either way: the endpoint always answers the
    same, to avoid account enumeration).
    """
    import json
    import logging
    import os
    import urllib.request

    base = os.environ.get(
        "APP_BASE_URL", "https://nine-lives-bookshelf.onrender.com"
    ).rstrip("/")
    link = f"{base}/reset.html?token={token}"
    api_key = os.environ.get("RESEND_API_KEY")
    if not api_key:
        logging.getLogger("nine-lives-bookshelf").warning(
            "Password reset requested but RESEND_API_KEY is not set; "
            "reset link not emailed."
        )
        return False
    payload = json.dumps(
        {
            "from": os.environ.get(
                "RESET_FROM_EMAIL",
                "Nine Lives Bookshelf <onboarding@resend.dev>",
            ),
            "to": [email],
            "subject": "Reset your Nine Lives Bookshelf password 🐾",
            "html": (
                "<p>Someone (hopefully you) asked to reset the password "
                "for your Nine Lives Bookshelf account.</p>"
                f'<p><a href="{link}">Choose a new password</a> — '
                "this link works once and expires in an hour.</p>"
                "<p>If this wasn't you, ignore this email; your shelf "
                "is safe and Lily is asleep on it.</p>"
            ),
        }
    ).encode()
    request = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status in (200, 201)
    except Exception:
        logging.getLogger("nine-lives-bookshelf").exception(
            "Password reset email failed to send."
        )
        return False
