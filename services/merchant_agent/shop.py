"""The merchant's own shop records: stock (with expiry), sales, bills to pay, alerts, today's summary, export.

Rules decide every number. Alerts are computed from the records each time they are read, so they can
never be stale or repeated. Money is integer paise, quantities are whole units, days follow Indian time.
"""
from __future__ import annotations

import csv
import io
import json
from xml.sax.saxutils import escape
import sqlite3
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field

import udhaar
from auth import connect, current_merchant
from auth import fail as _fail

EXPIRY_DAYS = 30
BILL_DAYS = 3
MAX_PAISE = udhaar.MAX_PAISE
IST = timezone(timedelta(hours=5, minutes=30))

router = APIRouter(prefix="/merchant/shop", tags=["shop"])
Merchant = Depends(current_merchant)

_SCHEMA = """
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mid TEXT NOT NULL, name TEXT NOT NULL,
  price_paise INTEGER NOT NULL DEFAULT 0, reorder_level INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mid TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id),
  type TEXT NOT NULL CHECK (type IN ('in','sale','less')), qty INTEGER NOT NULL CHECK (qty > 0),
  amount_paise INTEGER NOT NULL DEFAULT 0, expiry TEXT, request_id TEXT NOT NULL, created_at TEXT NOT NULL,
  voided_at TEXT, UNIQUE (mid, request_id)
);
CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mid TEXT NOT NULL, name TEXT NOT NULL, amount_paise INTEGER NOT NULL,
  due TEXT NOT NULL, paid_at TEXT, request_id TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (mid, request_id)
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mid TEXT NOT NULL, message_id TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
  payload TEXT NOT NULL, created_at TEXT NOT NULL, handled_at TEXT
);
CREATE TABLE IF NOT EXISTS snoozes (mid TEXT NOT NULL, key TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (mid, key));
"""


def today() -> date:
    return datetime.now(IST).date()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _db():
    return connect(udhaar._SCHEMA + _SCHEMA)


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    price_paise: int = Field(default=0, ge=0, le=MAX_PAISE, strict=True)
    reorder_level: int = Field(default=0, ge=0, le=100_000, strict=True)


class MoveIn(BaseModel):
    type: Literal["in", "sale", "less"]  # less = damaged, lost or a count correction
    qty: int = Field(gt=0, le=100_000, strict=True)
    amount_paise: int = Field(default=0, ge=0, le=MAX_PAISE, strict=True)
    expiry: Optional[date] = None
    request_id: str = Field(min_length=8, max_length=64)


class BillIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    amount_paise: int = Field(gt=0, le=MAX_PAISE, strict=True)
    due: date
    request_id: str = Field(min_length=8, max_length=64)


class SnoozeIn(BaseModel):
    key: str = Field(min_length=3, max_length=80)


def _name(raw: str) -> str:
    name = " ".join(raw.split())
    if not name:
        raise _fail(422, "BAD_NAME", "Enter a name.", "नाम डालिए।")
    return name


def batches_left(moves: list[Any]) -> list[tuple[Optional[str], int]]:
    """(expiry, units left) per delivery. Stock that leaves comes off the earliest expiry first."""
    gone = sum(m["qty"] for m in moves if m["type"] != "in")
    left: list[tuple[Optional[str], int]] = []
    for m in sorted((m for m in moves if m["type"] == "in"), key=lambda m: (m["expiry"] or "9999-12-31", m["id"])):
        used = min(gone, m["qty"])
        gone -= used
        if m["qty"] > used:
            left.append((m["expiry"], m["qty"] - used))
    return left


def _moves(con: sqlite3.Connection, mid: str, pid: int) -> list[sqlite3.Row]:
    return con.execute("SELECT * FROM moves WHERE mid=? AND product_id=? AND voided_at IS NULL ORDER BY id",
                       (mid, pid)).fetchall()


def _product(con: sqlite3.Connection, mid: str, pid: int) -> sqlite3.Row:
    row = con.execute("SELECT * FROM products WHERE id=? AND mid=?", (pid, mid)).fetchone()
    if row is None:
        raise _fail(404, "PRODUCT_NOT_FOUND", "No such item.", "यह सामान नहीं मिला।")
    return row


def _view(row: sqlite3.Row, moves: list[sqlite3.Row]) -> dict[str, Any]:
    left = batches_left(moves)
    stock = sum(q for _, q in left)
    soon = (today() + timedelta(days=EXPIRY_DAYS)).isoformat()
    now = today().isoformat()
    return {"id": row["id"], "name": row["name"], "price_paise": row["price_paise"],
            "reorder_level": row["reorder_level"], "stock": stock,
            "low": row["reorder_level"] > 0 and stock <= row["reorder_level"],
            "expired": sum(q for e, q in left if e and e < now),
            "expiring": sum(q for e, q in left if e and now <= e <= soon),
            "next_expiry": next((e for e, _ in left if e), None)}


def _products(con: sqlite3.Connection, mid: str) -> list[dict[str, Any]]:
    return [_view(p, _moves(con, mid, p["id"]))
            for p in con.execute("SELECT * FROM products WHERE mid=? ORDER BY name", (mid,))]


@router.get("/products")
def products(m: dict[str, str] = Merchant) -> list[dict[str, Any]]:
    with _db() as con:
        return _products(con, m["id"])


@router.post("/products", status_code=201)
def add_product(body: ProductIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    name = _name(body.name)
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")
        same = con.execute("SELECT * FROM products WHERE mid=? AND lower(name)=lower(?)", (m["id"], name)).fetchone()
        if same:
            return _view(same, _moves(con, m["id"], same["id"]))
        pid = con.execute("INSERT INTO products (mid,name,price_paise,reorder_level,created_at) VALUES (?,?,?,?,?)",
                          (m["id"], name, body.price_paise, body.reorder_level, _now())).lastrowid
        return _view(_product(con, m["id"], pid), [])


@router.post("/products/{pid}/moves", status_code=201)
def add_move(pid: int, body: MoveIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    mid = m["id"]
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")  # two sales at once must not both take the last unit
        row = _product(con, mid, pid)
        seen = con.execute("SELECT * FROM moves WHERE mid=? AND request_id=?", (mid, body.request_id)).fetchone()
        if seen:
            if (seen["product_id"], seen["type"], seen["qty"]) != (pid, body.type, body.qty):
                raise _fail(409, "REQUEST_ID_REUSED", "This request id was used for something else.",
                            "यह अनुरोध पहले इस्तेमाल हो चुका है।")
            return {**_view(row, _moves(con, mid, pid)), "move_id": seen["id"]}
        stock = sum(q for _, q in batches_left(_moves(con, mid, pid)))
        if body.type != "in" and body.qty > stock:
            raise _fail(409, "NOT_ENOUGH_STOCK", f"Only {stock} in stock.", f"स्टॉक में सिर्फ़ {stock} हैं।")
        amount = body.amount_paise or (row["price_paise"] * body.qty if body.type == "sale" else 0)
        expiry = body.expiry.isoformat() if body.type == "in" and body.expiry else None
        new_id = con.execute("INSERT INTO moves (mid,product_id,type,qty,amount_paise,expiry,request_id,created_at)"
                    " VALUES (?,?,?,?,?,?,?,?)",
                    (mid, pid, body.type, body.qty, amount, expiry, body.request_id, _now())).lastrowid
        return {**_view(row, _moves(con, mid, pid)), "move_id": new_id}


@router.post("/moves/{move_id}/void")
def void_move(move_id: int, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """Undo exactly this stock entry, even if others were written after it. Safe to repeat."""
    mid = m["id"]
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")
        move = con.execute("SELECT * FROM moves WHERE id=? AND mid=?", (move_id, mid)).fetchone()
        if move is None:
            raise _fail(404, "ENTRY_NOT_FOUND", "No such entry.", "यह एंट्री नहीं मिली।")
        row = _product(con, mid, move["product_id"])
        rest = [x for x in _moves(con, mid, row["id"]) if x["id"] != move_id]
        if sum(x["qty"] for x in rest if x["type"] == "in") < sum(x["qty"] for x in rest if x["type"] != "in"):
            raise _fail(409, "WOULD_GO_NEGATIVE", "Undo the later sale first.", "पहले बाद वाली बिक्री हटाइए।")
        con.execute("UPDATE moves SET voided_at=? WHERE id=? AND voided_at IS NULL", (_now(), move_id))
        return _view(row, rest)


@router.post("/products/{pid}/undo")
def undo_move(pid: int, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """Take back the latest entry for one item. The row is kept and no longer counts."""
    mid = m["id"]
    with _db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = _product(con, mid, pid)
        moves = _moves(con, mid, pid)
        if not moves:
            raise _fail(409, "NOTHING_TO_UNDO", "Nothing to undo.", "हटाने को कुछ नहीं है।")
        rest = moves[:-1]
        if sum(x["qty"] for x in rest if x["type"] == "in") < sum(x["qty"] for x in rest if x["type"] != "in"):
            raise _fail(409, "WOULD_GO_NEGATIVE", "Undo the later sale first.", "पहले बाद वाली बिक्री हटाइए।")
        con.execute("UPDATE moves SET voided_at=? WHERE id=?", (_now(), moves[-1]["id"]))
        return _view(row, rest)


def _bills(con: sqlite3.Connection, mid: str) -> list[dict[str, Any]]:
    out = []
    for b in con.execute("SELECT * FROM bills WHERE mid=? ORDER BY paid_at IS NOT NULL, due, id", (mid,)):
        days = (date.fromisoformat(b["due"]) - today()).days
        out.append({"id": b["id"], "name": b["name"], "amount_paise": b["amount_paise"], "due": b["due"],
                    "paid": b["paid_at"] is not None, "days_left": days})
    return out


@router.get("/bills")
def bills(m: dict[str, str] = Merchant) -> list[dict[str, Any]]:
    with _db() as con:
        return _bills(con, m["id"])


@router.post("/bills", status_code=201)
def add_bill(body: BillIn, m: dict[str, str] = Merchant) -> list[dict[str, Any]]:
    name = _name(body.name)
    with _db() as con:
        con.execute("INSERT OR IGNORE INTO bills (mid,name,amount_paise,due,request_id,created_at) VALUES (?,?,?,?,?,?)",
                    (m["id"], name, body.amount_paise, body.due.isoformat(), body.request_id, _now()))
        return _bills(con, m["id"])


@router.post("/bills/{bid}/paid")
def mark_paid(bid: int, paid: bool = True, m: dict[str, str] = Merchant) -> list[dict[str, Any]]:
    """The merchant records that they paid. Nothing here moves money."""
    with _db() as con:
        done = con.execute("UPDATE bills SET paid_at=? WHERE id=? AND mid=?",
                           (_now() if paid else None, bid, m["id"]))
        if done.rowcount == 0:
            raise _fail(404, "BILL_NOT_FOUND", "No such bill.", "यह बिल नहीं मिला।")
        return _bills(con, m["id"])


def build_alerts(con: sqlite3.Connection, mid: str) -> list[dict[str, Any]]:
    alerts: list[dict[str, Any]] = []

    def add(key: str, kind: str, urgent: bool, name: str, **data: Any) -> None:
        alerts.append({"key": key, "kind": kind, "urgent": urgent, "name": name, **data})

    for b in _bills(con, mid):
        if not b["paid"] and b["days_left"] <= BILL_DAYS:
            add(f"bill:{b['id']}", "bill", b["days_left"] <= 0, b["name"],
                amount_paise=b["amount_paise"], days_left=b["days_left"])
    for p in _products(con, mid):
        if p["expired"]:
            add(f"expired:{p['id']}", "expired", True, p["name"], qty=p["expired"])
        if p["expiring"]:
            add(f"expiring:{p['id']}", "expiring", False, p["name"], qty=p["expiring"], date=p["next_expiry"])
        if p["low"]:
            add(f"low:{p['id']}", "low_stock", p["stock"] == 0, p["name"], qty=p["stock"])
    for c in con.execute("SELECT * FROM customers WHERE mid=?", (mid,)).fetchall():
        balance, age = udhaar.position(udhaar._entries(con, mid, c["id"]))
        if balance > 0 and age >= udhaar.OVERDUE_DAYS:
            add(f"udhaar:{c['id']}", "udhaar", False, c["name"], amount_paise=balance, days=age)
    for e in con.execute("SELECT * FROM events WHERE mid=? AND handled_at IS NULL ORDER BY id DESC LIMIT 20", (mid,)):
        data = json.loads(e["payload"])
        add(f"event:{e['id']}", e["type"], e["type"] in ("edi.bounced", "chargeback.raised"), data.get("matched", ""),
            event_id=e["id"], amount_paise=data.get("amount_paise", 0))
    snoozed = {r["key"] for r in con.execute("SELECT key FROM snoozes WHERE mid=? AND day=?",
                                             (mid, today().isoformat()))}
    return sorted((a for a in alerts if a["key"] not in snoozed), key=lambda a: not a["urgent"])


@router.post("/alerts/snooze")
def snooze(body: SnoozeIn, m: dict[str, str] = Merchant) -> dict[str, bool]:
    """Hide one alert for the rest of today. It returns tomorrow if the problem is still there."""
    with _db() as con:
        con.execute("INSERT OR REPLACE INTO snoozes (mid,key,day) VALUES (?,?,?)",
                    (m["id"], body.key, today().isoformat()))
    return {"ok": True}


def _is_today(stamp: str) -> bool:
    return datetime.fromisoformat(stamp).astimezone(IST).date() == today()


@router.get("/today")
def summary(m: dict[str, str] = Merchant) -> dict[str, Any]:
    mid = m["id"]
    with _db() as con:
        sales = [r for r in con.execute(
            "SELECT * FROM moves WHERE mid=? AND type='sale' AND voided_at IS NULL", (mid,)) if _is_today(r["created_at"])]
        entries = [r for r in con.execute(
            "SELECT * FROM entries WHERE mid=? AND voided_at IS NULL", (mid,)) if _is_today(r["created_at"])]
        return {"date": today().isoformat(),
                "sales_paise": sum(r["amount_paise"] for r in sales), "units_sold": sum(r["qty"] for r in sales),
                "udhaar_given_paise": sum(r["amount_paise"] for r in entries if r["type"] == "given"),
                "udhaar_received_paise": sum(r["amount_paise"] for r in entries if r["type"] == "received"),
                "alerts": build_alerts(con, mid)}


def _cell(value: Any) -> Any:
    """A name beginning with = + - @ must not run as a formula when the file is opened in a spreadsheet."""
    return "'" + value if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r") else value


@router.get("/export.csv")
def export_csv(m: dict[str, str] = Merchant) -> Response:
    """Every record as one CSV, for an accountant or a spreadsheet import."""
    mid = m["id"]
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Date", "Type", "Party or item", "Quantity", "Amount (INR)"])
    with _db() as con:
        rows = [(r["created_at"], f"udhaar {r['type']}", r["name"], "", r["amount_paise"]) for r in con.execute(
            "SELECT e.*, c.name FROM entries e JOIN customers c ON c.id=e.customer_id"
            " WHERE e.mid=? AND e.voided_at IS NULL", (mid,))]
        rows += [(r["created_at"], {"in": "stock received", "sale": "sale", "less": "stock removed"}[r["type"]],
                  r["name"], r["qty"], r["amount_paise"]) for r in con.execute(
            "SELECT v.*, p.name FROM moves v JOIN products p ON p.id=v.product_id"
            " WHERE v.mid=? AND v.voided_at IS NULL", (mid,))]
        rows += [(r["paid_at"], "bill paid", r["name"], "", r["amount_paise"]) for r in con.execute(
            "SELECT * FROM bills WHERE mid=? AND paid_at IS NOT NULL", (mid,))]
    for stamp, kind, name, qty, paise in sorted(rows):
        day = datetime.fromisoformat(stamp).astimezone(IST).date().isoformat()
        writer.writerow([day, kind, _cell(name), qty, f"{paise / 100:.2f}"])
    return Response("﻿" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="buddy-records.csv"'})


@router.get("/export.xml")
def export_tally(m: dict[str, str] = Merchant) -> Response:
    """Udhaar and paid bills as Tally-style voucher XML. Not yet verified by importing into Tally."""
    mid = m["id"]
    with _db() as con:
        rows = [(r["created_at"], "Journal" if r["type"] == "given" else "Receipt",
                 (r["name"], "Sales") if r["type"] == "given" else ("Cash", r["name"]), r["amount_paise"])
                for r in con.execute("SELECT e.*, c.name FROM entries e JOIN customers c ON c.id=e.customer_id"
                                     " WHERE e.mid=? AND e.voided_at IS NULL", (mid,))]
        rows += [(r["paid_at"], "Payment", (r["name"], "Cash"), r["amount_paise"]) for r in con.execute(
            "SELECT * FROM bills WHERE mid=? AND paid_at IS NOT NULL", (mid,))]
    vouchers = []
    for stamp, kind, (debit, credit), paise in sorted(rows):
        day = datetime.fromisoformat(stamp).astimezone(IST).strftime("%Y%m%d")
        lines = "".join(
            f"<ALLLEDGERENTRIES.LIST><LEDGERNAME>{escape(name)}</LEDGERNAME>"
            f"<ISDEEMEDPOSITIVE>{flag}</ISDEEMEDPOSITIVE><AMOUNT>{sign}{paise / 100:.2f}</AMOUNT></ALLLEDGERENTRIES.LIST>"
            for name, flag, sign in ((debit, "Yes", "-"), (credit, "No", "")))
        vouchers.append(f'<TALLYMESSAGE><VOUCHER VCHTYPE="{kind}" ACTION="Create"><DATE>{day}</DATE>'
                        f"<VOUCHERTYPENAME>{kind}</VOUCHERTYPENAME>{lines}</VOUCHER></TALLYMESSAGE>")
    xml = ('<?xml version="1.0" encoding="UTF-8"?><ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>'
           "<BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>"
           + "".join(vouchers) + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>")
    return Response(xml, media_type="application/xml",
                    headers={"Content-Disposition": 'attachment; filename="buddy-tally.xml"'})


@router.get("/suggest")
def suggest(amount_paise: int, m: dict[str, str] = Merchant) -> list[dict[str, Any]]:
    """Which item could this payment be for: priced items whose price divides the amount and are in stock."""
    if amount_paise <= 0:
        return []
    with _db() as con:
        found = [{"id": p["id"], "name": p["name"], "qty": amount_paise // p["price_paise"]}
                 for p in _products(con, m["id"])
                 if p["price_paise"] and amount_paise % p["price_paise"] == 0
                 and 0 < amount_paise // p["price_paise"] <= p["stock"]]
    return sorted(found, key=lambda x: x["qty"])[:3]
