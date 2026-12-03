"""Udhaar (credit given to customers): the merchant's own records, stored in SQLite.

Rules, not a language model, decide every number here. Money is integer paise; times are UTC.
Nothing is sent to a customer from this service: a reminder is only drafted, and the merchant sends it.
"""
from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from auth import clean_phone, connect, current_merchant
from auth import fail as _fail

OVERDUE_DAYS = 15
MAX_PAISE = 10_000_000_00  # ₹1 crore per entry: anything larger is a typing mistake

router = APIRouter(prefix="/merchant/udhaar", tags=["udhaar"])

_SCHEMA = """
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mid TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  last_reminded_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mid TEXT NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  type TEXT NOT NULL CHECK (type IN ('given','received')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note TEXT,
  request_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  voided_at TEXT,
  UNIQUE (mid, request_id)
);
CREATE INDEX IF NOT EXISTS entries_customer ON entries (mid, customer_id);
"""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _db():
    return connect(_SCHEMA)


def _customer(con: sqlite3.Connection, mid: str, cid: int) -> sqlite3.Row:
    row = con.execute("SELECT * FROM customers WHERE id=? AND mid=?", (cid, mid)).fetchone()
    if row is None:
        raise _fail(404, "CUSTOMER_NOT_FOUND", "No such customer.", "यह ग्राहक नहीं मिला।")
    return row


def _entries(con: sqlite3.Connection, mid: str, cid: int) -> list[sqlite3.Row]:
    return con.execute(
        "SELECT * FROM entries WHERE mid=? AND customer_id=? AND voided_at IS NULL ORDER BY created_at, id",
        (mid, cid),
    ).fetchall()


def position(rows: list[Any], now: Optional[datetime] = None) -> tuple[int, int]:
    """(balance in paise, age in days of the oldest unpaid credit). Payments clear the oldest credit first."""
    open_credits: list[list[Any]] = []  # [created_at, unpaid_paise]
    paid = sum(r["amount_paise"] for r in rows if r["type"] == "received")
    for r in rows:
        if r["type"] != "given":
            continue
        used = min(paid, r["amount_paise"])
        paid -= used
        if r["amount_paise"] > used:
            open_credits.append([r["created_at"], r["amount_paise"] - used])
    balance = sum(c[1] for c in open_credits) - paid
    if not open_credits:
        return balance, 0
    oldest = datetime.fromisoformat(open_credits[0][0])
    return balance, max(0, ((now or _now()) - oldest).days)


def _view(row: sqlite3.Row, rows: list[sqlite3.Row]) -> dict[str, Any]:
    balance, age = position(rows)
    return {"id": row["id"], "name": row["name"], "phone": row["phone"], "balance_paise": balance,
            "age_days": age, "overdue": balance > 0 and age >= OVERDUE_DAYS,
            "last_reminded_at": row["last_reminded_at"]}


class CustomerIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    phone: Optional[str] = Field(default=None, max_length=20)


class EntryIn(BaseModel):
    customer_id: int
    type: Literal["given", "received"]
    amount_paise: int = Field(gt=0, le=MAX_PAISE, strict=True)
    note: Optional[str] = Field(default=None, max_length=200)
    request_id: str = Field(min_length=8, max_length=64)  # the same id twice records the money once


class ReminderIn(BaseModel):
    lang: Literal["hi", "en"] = "en"


def _phone(raw: Optional[str]) -> Optional[str]:
    return clean_phone(raw) if raw and raw.strip() else None


Merchant = Depends(current_merchant)


@router.get("")
def summary(m: dict[str, str] = Merchant) -> dict[str, Any]:
    mid = m["id"]
    with _db() as con:
        customers = [_view(c, _entries(con, mid, c["id"]))
                     for c in con.execute("SELECT * FROM customers WHERE mid=? ORDER BY name", (mid,))]
    customers.sort(key=lambda c: (not c["overdue"], -c["age_days"], -c["balance_paise"]))
    owing = [c for c in customers if c["balance_paise"] > 0]
    return {"total_paise": sum(c["balance_paise"] for c in owing), "owing_count": len(owing),
            "overdue_count": sum(c["overdue"] for c in owing), "overdue_after_days": OVERDUE_DAYS,
            "customers": customers, "as_of": _now().isoformat(timespec="seconds")}


@router.post("/customers", status_code=201)
def add_customer(body: CustomerIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    mid = m["id"]
    name = " ".join(body.name.split())
    if not name:
        raise _fail(422, "BAD_NAME", "Enter the customer's name.", "ग्राहक का नाम डालिए।")
    phone = _phone(body.phone)
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")
        same = con.execute("SELECT * FROM customers WHERE mid=? AND lower(name)=lower(?) AND phone IS ?",
                           (mid, name, phone)).fetchone()
        if same:  # a double tap must not create a second person
            return _view(same, _entries(con, mid, same["id"]))
        cid = con.execute("INSERT INTO customers (mid,name,phone,created_at) VALUES (?,?,?,?)",
                          (mid, name, phone, _now().isoformat())).lastrowid
        return _view(_customer(con, mid, cid), [])


@router.post("/entries", status_code=201)
def add_entry(body: EntryIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    mid = m["id"]
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")  # two payments at once must not both pass the balance check
        row = _customer(con, mid, body.customer_id)
        seen = con.execute("SELECT * FROM entries WHERE mid=? AND request_id=?",
                           (mid, body.request_id)).fetchone()
        if seen:
            same = (seen["customer_id"], seen["type"], seen["amount_paise"]) == (
                body.customer_id, body.type, body.amount_paise)
            if not same:
                raise _fail(409, "REQUEST_ID_REUSED", "This request id was used for a different entry.",
                            "यह अनुरोध पहले किसी और एंट्री के लिए हो चुका है।")
            return {**_view(row, _entries(con, mid, body.customer_id)), "entry_id": seen["id"]}
        balance, _ = position(_entries(con, mid, body.customer_id))
        if body.type == "received" and body.amount_paise > balance:
            raise _fail(409, "MORE_THAN_OWED", "That is more than this customer owes.",
                        "यह रकम बाकी उधार से ज़्यादा है।")
        new_id = con.execute("INSERT INTO entries (mid,customer_id,type,amount_paise,note,request_id,created_at)"
                    " VALUES (?,?,?,?,?,?,?)",
                    (mid, body.customer_id, body.type, body.amount_paise, body.note, body.request_id,
                     _now().isoformat())).lastrowid
        return {**_view(row, _entries(con, mid, body.customer_id)), "entry_id": new_id}


@router.get("/customers/{cid}")
def history(cid: int, m: dict[str, str] = Merchant) -> dict[str, Any]:
    mid = m["id"]
    with _db() as con:
        row = _customer(con, mid, cid)
        rows = _entries(con, mid, cid)
        return {**_view(row, rows), "entries": [
            {k: r[k] for k in ("id", "type", "amount_paise", "note", "created_at")} for r in reversed(rows)]}


@router.post("/entries/{entry_id}/void")
def void_entry(entry_id: int, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """Undo a wrong entry. The row is kept for the record and no longer counts."""
    mid = m["id"]
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")
        entry = con.execute("SELECT * FROM entries WHERE id=? AND mid=?", (entry_id, mid)).fetchone()
        if entry is None:
            raise _fail(404, "ENTRY_NOT_FOUND", "No such entry.", "यह एंट्री नहीं मिली।")
        con.execute("UPDATE entries SET voided_at=? WHERE id=? AND voided_at IS NULL",
                    (_now().isoformat(), entry_id))
        rows = _entries(con, mid, entry["customer_id"])
        if position(rows)[0] < 0:
            raise _fail(409, "WOULD_GO_NEGATIVE", "Undo the later payment first.", "पहले बाद वाला भुगतान हटाइए।")
        return _view(_customer(con, mid, entry["customer_id"]), rows)


@router.post("/customers/{cid}/reminder")
def reminder(cid: int, body: ReminderIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """Draft a polite reminder and a WhatsApp link. The merchant reviews and sends it."""
    mid, shop = m["id"], m["shop_name"]
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = _customer(con, mid, cid)
        balance, _ = position(_entries(con, mid, cid))
        if balance <= 0:
            raise _fail(409, "NOTHING_DUE", "This customer owes nothing.", "इस ग्राहक का कुछ बाकी नहीं है।")
        rupees, paise = divmod(balance, 100)
        amount = f"₹{rupees:,}" + (f".{paise:02d}" if paise else "")
        text = (f"नमस्ते {row['name']} जी, {shop} पर आपका {amount} बाकी है। सुविधा हो तो भेज दीजिए। धन्यवाद।"
                if body.lang == "hi" else
                f"Hello {row['name']}, a friendly reminder: {amount} is pending at {shop}. "
                "Please pay when convenient. Thank you.")
        con.execute("UPDATE customers SET last_reminded_at=? WHERE id=?", (_now().isoformat(), cid))
        target = f"91{row['phone']}" if row["phone"] else ""
        return {"message": text, "whatsapp_link": f"https://wa.me/{target}?text={quote(text)}"}
