"""Merchant login: mobile number + 6-digit PIN, with sign-up limited to people who hold the invite code.

PINs are stored only as scrypt hashes, session tokens only as SHA-256 hashes. Too many wrong tries lock
the number for a while. Sign-up is off unless BUDDY_INVITE_CODE is set.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import threading
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

SESSION_DAYS = 30
MAX_TRIES = 5
LOCK_MINUTES = 15

router = APIRouter(prefix="/merchant/auth", tags=["auth"])

_SCHEMA = """
CREATE TABLE IF NOT EXISTS merchants (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  shop_name TEXT NOT NULL,
  pin_salt BLOB NOT NULL,
  pin_hash BLOB NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  until TEXT NOT NULL
);
"""


def now() -> datetime:
    return datetime.now(timezone.utc)


def db_path() -> Path:
    return Path(os.getenv("UDHAAR_DB") or Path(__file__).parent / "data" / "udhaar.db")


@contextmanager
def connect(schema: str = "") -> Iterator[sqlite3.Connection]:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=10)
    con.row_factory = sqlite3.Row
    try:
        con.execute("PRAGMA foreign_keys = ON")
        con.executescript(_SCHEMA + schema)
        with con:  # one transaction: commit on success, roll back on error
            yield con
    finally:
        con.close()


def fail(status: int, error: str, message: str, message_hi: str) -> HTTPException:
    return HTTPException(status, detail={"error": error, "message": message, "message_hi": message_hi})


def clean_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if not re.fullmatch(r"[6-9]\d{9}", digits):
        raise fail(422, "BAD_PHONE", "Enter a 10-digit mobile number.", "10 अंकों का मोबाइल नंबर डालिए।")
    return digits


def _hash(pin: str, salt: bytes) -> bytes:
    return hashlib.scrypt(pin.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _check_lock(key: str) -> None:
    with connect() as con:
        row = con.execute("SELECT count, until FROM attempts WHERE key=?", (key,)).fetchone()
    if row and row["count"] >= MAX_TRIES and datetime.fromisoformat(row["until"]) > now():
        raise fail(429, "LOCKED", f"Too many wrong tries. Wait {LOCK_MINUTES} minutes.",
                   f"बहुत बार गलत कोशिश हुई। {LOCK_MINUTES} मिनट रुकिए।")


def _note_failure(key: str) -> None:
    """Own transaction, so raising the error afterwards cannot roll the count back."""
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT count, until FROM attempts WHERE key=?", (key,)).fetchone()
        fresh = row is None or datetime.fromisoformat(row["until"]) <= now()
        con.execute("INSERT OR REPLACE INTO attempts (key,count,until) VALUES (?,?,?)",
                    (key, 1 if fresh else row["count"] + 1, (now() + timedelta(minutes=LOCK_MINUTES)).isoformat()))


def _start_session(con: sqlite3.Connection, merchant: sqlite3.Row) -> dict[str, Any]:
    token = secrets.token_urlsafe(32)
    con.execute("DELETE FROM sessions WHERE expires_at <= ?", (now().isoformat(),))
    con.execute("INSERT INTO sessions (token_hash,merchant_id,expires_at) VALUES (?,?,?)",
                (_token_hash(token), merchant["id"], (now() + timedelta(days=SESSION_DAYS)).isoformat()))
    return {"token": token, "merchant": {"id": merchant["id"], "shop_name": merchant["shop_name"],
                                         "phone": merchant["phone"]}}


class SignupIn(BaseModel):
    phone: str = Field(max_length=20)
    pin: str = Field(pattern=r"^\d{6}$")
    shop_name: str = Field(min_length=1, max_length=60)
    invite_code: str = Field(max_length=100)


class LoginIn(BaseModel):
    phone: str = Field(max_length=20)
    pin: str = Field(pattern=r"^\d{6}$")


@router.post("/signup", status_code=201)
def signup(body: SignupIn) -> dict[str, Any]:
    expected = os.getenv("BUDDY_INVITE_CODE", "").strip()
    if not expected:
        raise fail(403, "SIGNUP_CLOSED", "Sign-up is closed. Set BUDDY_INVITE_CODE on the server.",
                   "नया खाता अभी बंद है।")
    _check_lock("invite")
    if not hmac.compare_digest(body.invite_code.strip().encode(), expected.encode()):
        _note_failure("invite")
        raise fail(403, "BAD_INVITE", "Wrong invite code.", "इनवाइट कोड गलत है।")
    phone = clean_phone(body.phone)
    shop = " ".join(body.shop_name.split())
    if not shop:
        raise fail(422, "BAD_SHOP", "Enter your shop name.", "दुकान का नाम डालिए।")
    if len(set(body.pin)) == 1 or body.pin in ("123456", "654321"):
        raise fail(422, "WEAK_PIN", "Choose a PIN that is harder to guess.", "थोड़ा मुश्किल PIN रखिए।")
    salt = secrets.token_bytes(16)
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        if con.execute("SELECT 1 FROM merchants WHERE phone=?", (phone,)).fetchone():
            raise fail(409, "PHONE_TAKEN", "This number already has an account. Log in.",
                       "इस नंबर से खाता बना हुआ है। लॉग इन कीजिए।")
        mid = "M_" + secrets.token_hex(8)
        con.execute("INSERT INTO merchants (id,phone,shop_name,pin_salt,pin_hash,created_at) VALUES (?,?,?,?,?,?)",
                    (mid, phone, shop, salt, _hash(body.pin, salt), now().isoformat()))
        return _start_session(con, con.execute("SELECT * FROM merchants WHERE id=?", (mid,)).fetchone())


@router.post("/login")
def login(body: LoginIn) -> dict[str, Any]:
    phone = clean_phone(body.phone)
    key = f"login:{phone}"
    _check_lock(key)
    with connect() as con:
        row = con.execute("SELECT * FROM merchants WHERE phone=?", (phone,)).fetchone()
    # hash even for an unknown number, so response time does not reveal who has an account
    given = _hash(body.pin, row["pin_salt"] if row else b"\0" * 16)
    if row is None or not hmac.compare_digest(given, row["pin_hash"]):
        _note_failure(key)
        raise fail(401, "BAD_LOGIN", "Wrong mobile number or PIN.", "मोबाइल नंबर या PIN गलत है।")
    with connect() as con:
        con.execute("DELETE FROM attempts WHERE key=?", (key,))
        return _start_session(con, row)


def _bearer(authorization: Optional[str]) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    return token.strip() if scheme.lower() == "bearer" else ""


# ---- open demo (BUDDY_DEMO=1): a public site where every visitor sees one shared sample shop ----
DEMO_ID, DEMO_PHONE = "M_demo", "9000000000"
_demo_lock = threading.Lock()


def demo_on() -> bool:
    return os.getenv("BUDDY_DEMO", "").strip() == "1"


def demo_merchant() -> dict[str, str]:
    """The sample shop, created on first use. Same id on every server instance, so no session is needed."""
    merchant = {"id": DEMO_ID, "shop_name": "Sharma Electronics", "phone": DEMO_PHONE}
    with _demo_lock:
        with connect() as con:
            if con.execute("SELECT 1 FROM merchants WHERE id=?", (DEMO_ID,)).fetchone():
                return merchant
            salt = secrets.token_bytes(16)  # a random PIN nobody knows: this account cannot be logged into
            con.execute("INSERT INTO merchants (id,phone,shop_name,pin_salt,pin_hash,created_at) VALUES (?,?,?,?,?,?)",
                        (DEMO_ID, DEMO_PHONE, merchant["shop_name"], salt, _hash(secrets.token_hex(16), salt),
                         now().isoformat()))
        import sample_shop  # imported late: it imports this module
        sample_shop.load(DEMO_PHONE, replace=True)
    return merchant


@router.post("/demo")
def demo() -> dict[str, Any]:
    if not demo_on():
        raise fail(404, "NO_DEMO", "This server needs a login.", "लॉग इन ज़रूरी है।")
    return {"token": "demo", "merchant": demo_merchant()}


def current_merchant(authorization: Optional[str] = Header(default=None)) -> dict[str, str]:
    """The only source of a merchant id for protected routes: never trust one sent by the client."""
    if demo_on():
        return demo_merchant()  # only ever the sample shop, whatever token was sent
    token = _bearer(authorization)
    if token:
        with connect() as con:
            row = con.execute(
                "SELECT m.id, m.shop_name, m.phone FROM sessions s JOIN merchants m ON m.id=s.merchant_id"
                " WHERE s.token_hash=? AND s.expires_at > ?", (_token_hash(token), now().isoformat())).fetchone()
        if row:
            return dict(row)
    raise fail(401, "LOGIN_REQUIRED", "Please log in.", "कृपया लॉग इन कीजिए।")


@router.get("/me")
def me(merchant: dict[str, str] = Depends(current_merchant)) -> dict[str, str]:
    return merchant


@router.post("/logout")
def logout(authorization: Optional[str] = Header(default=None)) -> dict[str, bool]:
    with connect() as con:
        con.execute("DELETE FROM sessions WHERE token_hash=?", (_token_hash(_bearer(authorization)),))
    return {"ok": True}
