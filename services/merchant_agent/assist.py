"""Everyday help: understand a spoken or typed entry, import a stock list, count stock at closing,
draft a reorder and write the day's summary.

Understanding is rule based. It only proposes; the app shows the proposal and saves after the merchant
confirms, through the same routes a tap would use.
"""
from __future__ import annotations

import csv
import io
import re
from datetime import date, datetime
from typing import Any, Literal, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

import shop
import udhaar
from auth import current_merchant
from auth import fail as _fail

router = APIRouter(prefix="/merchant/shop", tags=["assist"])
Merchant = Depends(current_merchant)
MAX_ROWS = 500

_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_N = r"(?P<name>.+?)"
_A = r"(?P<amt>\d+(?:\.\d{1,2})?)"
_Q = r"(?P<qty>\d{1,5})"
_UDH = r"(?:udhaar|udhar|udhaari|उधार|उधारी)"
_GAVE = r"(?:diya|diye|दिया|दिए|दिये)"
_GOT = r"(?:mile|mila|aaye|aaya|मिले|मिला|आए|आया)"
_SOLD = r"(?:bika|bike|biki|bik gaya|bik gaye|bech[ae]|sold|बिका|बिके|बिकी|बिक गया|बिक गए|बेचा|बेचे)"
_CAME = r"(?:aaya|aaye|aayi|came|आया|आए|आई|आये)"

_RULES: list[tuple[str, str]] = [
    ("received", rf"^{_N} (?:se|से) {_A} {_GOT}$"),
    ("received", rf"^{_N} (?:ne|ने) {_A} (?:{_GAVE}|wapas kiya|वापस किए|वापस किया)$"),
    ("received", rf"^received {_A} from {_N}$"),
    ("received", rf"^{_N} paid {_A}$"),
    ("given", rf"^{_N} (?:ko|को) {_A}(?: (?:ka |का )?{_UDH})?(?: {_GAVE})?$"),
    ("given", rf"^{_N} (?:ka|का) {_A} {_UDH}$"),
    ("given", rf"^(?:gave|lent) {_N} {_A}$"),
    ("given", rf"^{_N} owes {_A}$"),
    ("sale", rf"^sold {_Q} {_N}$"),
    ("sale", rf"^{_Q} {_N} {_SOLD}$"),
    ("sale", rf"^{_N} {_Q} {_SOLD}$"),
    ("stock_in", rf"^{_Q} {_N} {_CAME}$"),
    ("stock_in", rf"^{_N} {_Q} {_CAME}$"),
]


def _tidy(text: str) -> str:
    text = text.translate(_DIGITS).strip().lower()
    text = re.sub(r"[₹]|(?<=\d),(?=\d)", "", text)
    text = re.sub(r"\b(?:rs\.?|rupees?|rupaye|rupay|रुपये|रुपए|रु\.?)(?=\s|$|\d)", " ", text)
    return re.sub(r"\s+", " ", text).strip(" .!?।")


def understand(text: str) -> Optional[dict[str, str]]:
    clean = _tidy(text)
    for action, pattern in _RULES:
        found = re.match(pattern, clean)
        if found:
            return {"action": action, **{k: v.strip() for k, v in found.groupdict().items() if v}}
    return None


def _match(rows: list[Any], name: str) -> list[Any]:
    exact = [r for r in rows if r["name"].lower() == name]
    return exact or [r for r in rows if name in r["name"].lower()]


class TextIn(BaseModel):
    text: str = Field(min_length=2, max_length=200)
    lang: Literal["hi", "en"] = "en"


@router.post("/understand")
def propose(body: TextIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    hi = body.lang == "hi"
    said = understand(body.text)
    if said is None:
        raise _fail(422, "NOT_UNDERSTOOD", "Try: 'Ramesh ko 500 udhaar', 'Ramesh se 200 mile' or '2 milk bika'.",
                    "ऐसे बोलिए: 'रमेश को 500 उधार', 'रमेश से 200 मिले' या '2 दूध बिका'।")
    action, name = said["action"], said["name"]
    with shop._db() as con:
        if action in ("given", "received"):
            found = _match(con.execute("SELECT * FROM customers WHERE mid=?", (m["id"],)).fetchall(), name)
        else:
            found = _match(con.execute("SELECT * FROM products WHERE mid=?", (m["id"],)).fetchall(), name)
    if len(found) > 1:
        choices = ", ".join(r["name"] for r in found[:4])
        raise _fail(409, "WHICH_ONE", f"Which one: {choices}? Say the full name.", f"कौन सा: {choices}? पूरा नाम बोलिए।")
    if not found and action != "given":
        raise _fail(404, "NOT_FOUND", f"'{name}' is not in your records.", f"'{name}' आपके हिसाब में नहीं है।")
    label = found[0]["name"] if found else name.title()
    out: dict[str, Any] = {"action": action, "id": found[0]["id"] if found else None, "name": label}
    if action in ("given", "received"):
        paise = round(float(said["amt"]) * 100)
        if not 0 < paise <= udhaar.MAX_PAISE:
            raise _fail(422, "BAD_AMOUNT", "Check the amount.", "रकम जाँचिए।")
        out["amount_paise"] = paise
        money = f"₹{paise / 100:,.0f}" if paise % 100 == 0 else f"₹{paise / 100:,.2f}"
        out["confirm"] = ((f"{label} को {money} उधार लिखूँ?" if action == "given" else f"{label} से {money} मिले, लिखूँ?") if hi else
                          (f"Write {money} udhaar for {label}?" if action == "given" else f"Record {money} received from {label}?"))
    else:
        out["qty"] = int(said["qty"])
        if out["qty"] <= 0:
            raise _fail(422, "BAD_QTY", "Check the number.", "गिनती जाँचिए।")
        out["confirm"] = ((f"{out['qty']} {label} बिके, लिखूँ?" if action == "sale" else f"{out['qty']} {label} आए, जोड़ूँ?") if hi else
                          (f"Record {out['qty']} {label} sold?" if action == "sale" else f"Add {out['qty']} {label} to stock?"))
    return out


class ImportIn(BaseModel):
    text: str = Field(min_length=1, max_length=100_000)
    commit: bool = False
    request_id: str = Field(min_length=8, max_length=40)


def read_rows(text: str) -> tuple[list[dict[str, Any]], list[str]]:
    """Columns: name, qty, price, reorder, expiry (YYYY-MM-DD). Only name is required."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    fields = [f.strip().lower() for f in reader.fieldnames or []]
    if "name" not in fields:
        return [], ["The first line must have a 'name' column."]
    reader.fieldnames = fields
    rows: list[dict[str, Any]] = []
    errors: list[str] = []
    for number, raw in enumerate(reader, start=2):
        if len(rows) >= MAX_ROWS:
            errors.append(f"Only {MAX_ROWS} items at a time.")
            break
        cell = {k: (v or "").strip() for k, v in raw.items() if k}
        if not any(cell.values()):
            continue
        try:
            name = " ".join(cell.get("name", "").split())
            qty, reorder = int(cell.get("qty") or 0), int(cell.get("reorder") or 0)
            paise = round(float(cell.get("price") or 0) * 100)
            expiry = date.fromisoformat(cell["expiry"]).isoformat() if cell.get("expiry") else None
            if not name or len(name) > 60 or not 0 <= qty <= 100_000 or not 0 <= reorder <= 100_000 \
                    or not 0 <= paise <= udhaar.MAX_PAISE:
                raise ValueError
        except (ValueError, OverflowError):
            errors.append(f"Line {number}: check name, numbers and date.")
            continue
        rows.append({"name": name, "qty": qty, "price_paise": paise, "reorder_level": reorder, "expiry": expiry})
    return rows, errors


@router.post("/import")
def import_stock(body: ImportIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """Preview first. Saving needs every line to be correct, and the same upload counts once."""
    rows, errors = read_rows(body.text)
    if not body.commit or errors or not rows:
        return {"saved": False, "rows": rows[:20], "count": len(rows), "errors": errors[:10]}
    mid = m["id"]
    with shop._db() as con:
        con.execute("BEGIN IMMEDIATE")
        for i, r in enumerate(rows):
            found = con.execute("SELECT id FROM products WHERE mid=? AND lower(name)=lower(?)", (mid, r["name"])).fetchone()
            pid = found["id"] if found else con.execute(
                "INSERT INTO products (mid,name,price_paise,reorder_level,created_at) VALUES (?,?,?,?,?)",
                (mid, r["name"], r["price_paise"], r["reorder_level"], shop._now())).lastrowid
            if r["qty"]:
                con.execute("INSERT OR IGNORE INTO moves (mid,product_id,type,qty,expiry,request_id,created_at)"
                            " VALUES (?,?,'in',?,?,?,?)", (mid, pid, r["qty"], r["expiry"], f"{body.request_id}:{i}", shop._now()))
    return {"saved": True, "count": len(rows), "rows": [], "errors": []}


class CountIn(BaseModel):
    count: int = Field(ge=0, le=100_000, strict=True)
    request_id: str = Field(min_length=8, max_length=64)


@router.post("/products/{pid}/count")
def closing_count(pid: int, body: CountIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """The merchant says what is really on the shelf; the difference is recorded, not overwritten."""
    mid = m["id"]
    with shop._db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = shop._product(con, mid, pid)
        if not con.execute("SELECT 1 FROM moves WHERE mid=? AND request_id=?", (mid, body.request_id)).fetchone():
            stock = sum(q for _, q in shop.batches_left(shop._moves(con, mid, pid)))
            if body.count != stock:
                con.execute("INSERT INTO moves (mid,product_id,type,qty,request_id,created_at) VALUES (?,?,?,?,?,?)",
                            (mid, pid, "in" if body.count > stock else "less", abs(body.count - stock),
                             body.request_id, shop._now()))
        return shop._view(row, shop._moves(con, mid, pid))


@router.get("/reorder")
def reorder(lang: Literal["hi", "en"] = "en", m: dict[str, str] = Merchant) -> dict[str, Any]:
    """A draft order for the supplier. The merchant edits and sends it; nothing is ordered here."""
    with shop._db() as con:
        low = [p for p in shop._products(con, m["id"]) if p["low"]]
    items = [{"name": p["name"], "stock": p["stock"], "suggest": max(p["reorder_level"] * 2 - p["stock"], 1)} for p in low]
    if not items:
        return {"items": [], "message": "", "whatsapp_link": ""}
    head = f"नमस्ते, {m['shop_name']} के लिए यह सामान भेज दीजिए:" if lang == "hi" else f"Hello, please send this for {m['shop_name']}:"
    message = "\n".join([head] + [f"- {i['name']}: {i['suggest']}" for i in items])
    return {"items": items, "message": message, "whatsapp_link": f"https://wa.me/?text={quote(message)}"}


@router.get("/brief")
def brief(lang: Literal["hi", "en"] = "en", m: dict[str, str] = Merchant) -> dict[str, Any]:
    """The day in a few lines, from the records only."""
    day = shop.summary(m)
    with shop._db() as con:
        owed = sum(udhaar.position(udhaar._entries(con, m["id"], c["id"]))[0]
                   for c in con.execute("SELECT id FROM customers WHERE mid=?", (m["id"],)).fetchall())
    rupees = lambda p: f"₹{p / 100:,.0f}"
    n = len(day["alerts"])
    if lang == "hi":
        lines = [f"आज की बिक्री: {rupees(day['sales_paise'])}", f"उधार वापस मिला: {rupees(day['udhaar_received_paise'])}",
                 f"कुल उधार बाकी: {rupees(owed)}", f"ध्यान देने वाले काम: {n}"]
    else:
        lines = [f"Sales today: {rupees(day['sales_paise'])}", f"Udhaar received: {rupees(day['udhaar_received_paise'])}",
                 f"Total udhaar pending: {rupees(owed)}", f"Things that need you: {n}"]
    message = "\n".join(lines)
    return {"message": message, "whatsapp_link": f"https://wa.me/?text={quote(message)}"}


# ----------------------------------------------------------------------------- asking Buddy about the shop
_PAYMENT_TALK = ("settlement", "सेटलमेंट", "deducted", "kata", "कटे", "utr", "refund", "रिफंड", "bank", "बैंक", "edi",
                 "screenshot", "chargeback", "चार्जबैक", "proof", "सबूत", "soundbox", "साउंडबॉक्स", "loan", "लोन")
_TOPICS = (
    ("udhaar", ("udhaar", "udhar", "उधार", "owes me", "owe me", "baaki", "बाकी")),
    ("stock", ("stock", "स्टॉक", "maal", "माल", "kitna bacha", "कितना बचा", "कितने बचे", "kitne bache", "left")),
    ("bills", ("bill", "बिल", "dena hai", "देना है", "to pay")),
    ("sales", ("sale", "sales", "बिक्री", "bikri", "kamai", "कमाई")),
    ("todo", ("attention", "ध्यान", "pending work", "aaj kya", "आज क्या", "what should i do", "summary", "सार")),
)


def topic(text: str) -> Optional[str]:
    """Which shop question this is, or None. Payment-support problems belong to the other agents."""
    clean = _tidy(text)
    if any(word in clean for word in _PAYMENT_TALK) or re.search(r"\d{3,}", clean):
        return None
    return next((name for name, words in _TOPICS if any(re.search(rf"(?<![a-z]){re.escape(w)}", clean) for w in words)), None)


def answer(kind: str, text: str, m: dict[str, str], hi: bool) -> str:
    clean, mid = _tidy(text), m["id"]
    rupees = lambda p: f"₹{p / 100:,.0f}" if p % 100 == 0 else f"₹{p / 100:,.2f}"
    if kind in ("sales", "todo"):
        day = shop.summary(m)
        if kind == "sales":
            return (f"आज की बिक्री {rupees(day['sales_paise'])} है।" if hi else f"Sales today are {rupees(day['sales_paise'])}.")
        names = [a["name"] for a in day["alerts"] if a["name"]][:3]
        n = len(day["alerts"])
        if not n:
            return "अभी कोई काम बाकी नहीं है।" if hi else "Nothing needs you right now."
        return (f"{n} काम आपका ध्यान चाहते हैं। {', '.join(names)}" if hi else f"{n} things need you. {', '.join(names)}").strip()
    with shop._db() as con:
        if kind == "udhaar":
            owing = [(c["name"], udhaar.position(udhaar._entries(con, mid, c["id"]))[0])
                     for c in con.execute("SELECT * FROM customers WHERE mid=?", (mid,)).fetchall()]
            one = next(((n, b) for n, b in owing if n.lower() in clean), None)
            if one:
                return f"{one[0]} का {rupees(one[1])} बाकी है।" if hi else f"{one[0]} owes {rupees(one[1])}."
            due = sorted((x for x in owing if x[1] > 0), key=lambda x: -x[1])
            if not due:
                return "कोई उधार बाकी नहीं है।" if hi else "No udhaar is pending."
            total, top = sum(b for _, b in due), ", ".join(f"{n} {rupees(b)}" for n, b in due[:3])
            return (f"कुल {rupees(total)} उधार बाकी है। {top}" if hi else f"{rupees(total)} udhaar is pending. {top}")
        if kind == "stock":
            items = shop._products(con, mid)
            one = next((p for p in items if p["name"].lower() in clean or p["name"].lower().split()[0] in clean.split()), None)
            if one:
                return f"{one['name']}: {one['stock']} बचे हैं।" if hi else f"{one['name']}: {one['stock']} left."
            low = [f"{p['name']} {p['stock']}" for p in items if p["low"]]
            if not items:
                return "अभी स्टॉक में कोई सामान नहीं लिखा है।" if hi else "No stock is recorded yet."
            if not low:
                return "कोई सामान कम नहीं है।" if hi else "Nothing is running low."
            return f"यह सामान कम है: {', '.join(low[:4])}।" if hi else f"Running low: {', '.join(low[:4])}."
        unpaid = [b for b in shop._bills(con, mid) if not b["paid"]]
        if not unpaid:
            return "कोई बिल बाकी नहीं है।" if hi else "No bills are waiting."
        first, total = unpaid[0], sum(b["amount_paise"] for b in unpaid)
        return (f"{len(unpaid)} बिल बाकी हैं, कुल {rupees(total)}। अगला {first['name']}, {first['due']} को।" if hi else
                f"{len(unpaid)} bills to pay, {rupees(total)} in all. Next is {first['name']} on {first['due']}.")


# ----------------------------------------------------------------------------- "why is there one less?"
_WHY = re.compile(r"\bwhy\b|\bkyu?n?\b|क्यों|kahan ga|कहाँ ग|कहां ग|\binstead\b|\bhistory\b|kab bik|कब बिक|when .*sold|kaise kam|कैसे कम|\bless\b|\bmissing\b")


def _words(text: str) -> list[str]:
    return [w[:-1] if len(w) > 2 and w.endswith("s") else w for w in re.findall(r"[a-z]{2,}", text.lower())]


def find_items(items: list[dict[str, Any]], clean: str) -> list[dict[str, Any]]:
    """Items the question is about. "tv" means the TV before it means the TV remote (the last word names the thing)."""
    asked = set(_words(clean)) - {"why", "the", "are", "there", "of", "instead", "is", "my", "kyu", "kyun", "hai", "ka", "ki", "se"}
    scored = []
    for p in items:
        words = _words(p["name"])
        score = len(asked & set(words)) + (0.5 if words and words[-1] in asked else 0)
        scored.append((score, p))
    best = max((s for s, _ in scored), default=0)
    return [p for s, p in scored if best and s == best]


def history_answer(text: str, m: dict[str, str], hi: bool) -> Optional[dict[str, Any]]:
    """What came in and what went out for one item, with dates, straight from the records."""
    clean = _tidy(text)
    if not _WHY.search(clean) or any(w in clean for w in _PAYMENT_TALK):
        return None
    with shop._db() as con:
        found = find_items(shop._products(con, m["id"]), clean)
        if not found:
            return None
        if len(found) > 1:
            # "5 instead of 6" names the item by its numbers; "when was it sold" by being the one that sold
            said = {int(n) for n in re.findall(r"(?<![\w-])\d{1,4}(?![\w-])", clean)}
            moves_of = {p["id"]: shop._moves(con, m["id"], p["id"]) for p in found}
            fits = [p for p in found if len(said) >= 2 and p["stock"] in said
                    and sum(x["qty"] for x in moves_of[p["id"]] if x["type"] == "in") in said]
            fits = fits or [p for p in found if any(x["type"] == "sale" for x in moves_of[p["id"]])]
            found = fits if len(fits) == 1 else found
        if len(found) > 1:
            names = ", ".join(p["name"] for p in found[:4])
            return {"handled": True, "answer": f"कौन सा: {names}?" if hi else f"Which one: {names}?"}
        item = found[0]
        moves = shop._moves(con, m["id"], item["id"])
    day = lambda stamp: datetime.fromisoformat(stamp).astimezone(shop.IST).strftime("%-d %b, %-I:%M %p")
    rows = [{"type": x["type"], "qty": x["qty"], "when": day(x["created_at"])} for x in reversed(moves)]
    came = sum(x["qty"] for x in moves if x["type"] == "in")
    sold = [r for r in rows if r["type"] == "sale"]
    lost = sum(r["qty"] for r in rows if r["type"] == "less")
    if sold:
        last = sold[0]
        detail = (f"{last['qty']} {last['when']} को बिका।" if hi else f"{last['qty']} was sold on {last['when']}.")
    elif lost:
        detail = f"{lost} खराब या गुम दर्ज हैं।" if hi else f"{lost} recorded as damaged or missing."
    else:
        detail = "कोई बिक्री दर्ज नहीं है।" if hi else "No sale is recorded."
    head = (f"{item['name']}: {item['stock']} बचे हैं, {came} आए थे।" if hi else f"{item['name']}: {item['stock']} left out of {came} received.")
    return {"handled": True, "answer": f"{head} {detail}",
            "history": {"name": item["name"], "stock": item["stock"], "received": came, "moves": rows[:8]}}


@router.post("/ask")
def ask(body: TextIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """One door for the Buddy chat: a new entry to confirm, a question about the shop, or neither."""
    if understand(body.text):
        try:
            return {"handled": True, "proposal": propose(body, m)}
        except Exception as exc:  # understood, but the records cannot take it: say why
            detail = getattr(exc, "detail", None)
            if not isinstance(detail, dict):
                raise
            return {"handled": True, "answer": detail["message_hi" if body.lang == "hi" else "message"]}
    why = history_answer(body.text, m, body.lang == "hi")
    if why:
        return why
    kind = topic(body.text)
    if kind is None:
        return {"handled": False}
    return {"handled": True, "answer": answer(kind, body.text, m, body.lang == "hi")}


# ----------------------------------------------------------------------------- replying to the shop's customers
class CustomerAsk(BaseModel):
    message: str = Field(min_length=2, max_length=300)
    lang: Literal["hi", "en"] = "en"


@router.post("/support/reply")
def support_reply(body: CustomerAsk, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """Draft an answer to a customer's price or availability question. Never mentions udhaar or other people,
    and never states a count: only what the merchant would say across the counter."""
    hi, clean = body.lang == "hi", _tidy(body.message)
    with shop._db() as con:
        items = shop._products(con, m["id"])
    asked = {w for w in re.findall(r"[a-z]{3,}", clean) if w not in ("hai", "kya", "the", "you", "have", "price", "for", "and")}
    scored = [(len(asked & set(re.findall(r"[a-z]{3,}", p["name"].lower()))), p) for p in items]
    best = max((score for score, _ in scored), default=0)
    found = [p for score, p in scored if best and score == best]
    lines = []
    for p in found[:3]:
        have = p["stock"] - p["expired"] > 0
        price = f"₹{p['price_paise'] / 100:,.0f}" if p["price_paise"] else ""
        if hi:
            lines.append(f"{p['name']} {'उपलब्ध है' if have else 'अभी खत्म है'}" + (f", दाम {price}" if price and have else "") + "।")
        else:
            lines.append(f"{p['name']} is {'available' if have else 'out of stock right now'}" + (f" at {price}" if price and have else "") + ".")
    if not lines:
        lines = ["मैं देखकर बताता हूँ।" if hi else "Let me check and get back to you."]
    greet, bye = ("नमस्ते,", f"धन्यवाद, {m['shop_name']}") if hi else ("Hello,", f"Thank you, {m['shop_name']}")
    message = "\n".join([greet, *lines, bye])
    return {"found": bool(found), "message": message, "whatsapp_link": f"https://wa.me/?text={quote(message)}"}
