"""A2A, the other direction: the payments-side agent tells Buddy that something happened.

An event is signed with a shared secret (BUDDY_A2A_SECRET), must be recent, and is accepted once per
message_id. A received payment settles udhaar only when the payer's mobile number matches exactly one
customer; anything uncertain is shown to the merchant instead of guessed.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

import auth
import shop
import udhaar
from auth import current_merchant
from auth import fail as _fail

MAX_SKEW = timedelta(minutes=5)
TYPES = ("payment.received", "edi.bounced", "settlement.short", "chargeback.raised", "device.battery_low")

router = APIRouter(tags=["a2a-events"])
Merchant = Depends(current_merchant)


class Envelope(BaseModel):
    message_id: str = Field(min_length=8, max_length=64)
    type: Literal["payment.received", "edi.bounced", "settlement.short", "chargeback.raised", "device.battery_low"]
    merchant_phone: str = Field(max_length=20)
    sent_at: str = Field(max_length=40)
    payload: dict[str, Any]
    signature: str = Field(max_length=128)


def sign(fields: dict[str, Any], secret: str) -> str:
    """Same canonical form on both sides: sorted keys, no spaces, UTF-8."""
    body = json.dumps({k: v for k, v in fields.items() if k != "signature"}, sort_keys=True,
                      separators=(",", ":"), ensure_ascii=False)
    return hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()


def _paise(payload: dict[str, Any]) -> int:
    value = payload.get("amount_paise", 0)
    return value if type(value) is int and 0 <= value <= udhaar.MAX_PAISE else 0


def _accept(event: Envelope) -> dict[str, Any]:
    if auth.demo_on() and event.merchant_phone == auth.DEMO_PHONE:
        auth.demo_merchant()
    with shop._db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT id FROM merchants WHERE phone=?", (event.merchant_phone,)).fetchone()
        if row is None:
            raise _fail(404, "UNKNOWN_MERCHANT", "No such merchant.", "व्यापारी नहीं मिला।")
        mid = row["id"]
        if con.execute("SELECT 1 FROM events WHERE message_id=?", (event.message_id,)).fetchone():
            return {"status": "DUPLICATE"}
        payload = {"amount_paise": _paise(event.payload),
                   **{k: str(event.payload[k])[:60] for k in ("ref", "payer_phone", "payer_name") if k in event.payload}}
        handled = None
        status = "ACCEPTED"
        if event.type == "payment.received" and payload["amount_paise"]:
            phone = payload.get("payer_phone")
            matches = con.execute("SELECT * FROM customers WHERE mid=? AND phone=?", (mid, phone)).fetchall() if phone else []
            if len(matches) == 1:
                balance, _ = udhaar.position(udhaar._entries(con, mid, matches[0]["id"]))
                if 0 < payload["amount_paise"] <= balance:
                    con.execute("INSERT INTO entries (mid,customer_id,type,amount_paise,note,request_id,created_at)"
                                " VALUES (?,?,'received',?,?,?,?)",
                                (mid, matches[0]["id"], payload["amount_paise"], "Matched UPI payment",
                                 f"evt:{event.message_id}", shop._now()))
                    payload["matched"] = matches[0]["name"]
                    status = "MATCHED_UDHAAR"
        con.execute("INSERT INTO events (mid,message_id,type,payload,created_at,handled_at) VALUES (?,?,?,?,?,?)",
                    (mid, event.message_id, event.type, json.dumps(payload, ensure_ascii=False), shop._now(), handled))
        return {"status": status}


@router.post("/a2a/event")
def receive(event: Envelope) -> dict[str, Any]:
    """Server to server. No merchant session: the signature is the proof of who is calling."""
    secret = os.getenv("BUDDY_A2A_SECRET", "")
    if len(secret) < 16:
        raise _fail(403, "A2A_CLOSED", "Events are off: set BUDDY_A2A_SECRET.", "इवेंट बंद हैं।")
    # sign what was received, so the sender's exact payload is what gets verified
    if not hmac.compare_digest(sign(event.model_dump(), secret).encode(), event.signature.encode()):
        raise _fail(401, "BAD_SIGNATURE", "Signature check failed.", "हस्ताक्षर गलत है।")
    try:
        sent = datetime.fromisoformat(event.sent_at)
        fresh = abs(datetime.now(timezone.utc) - sent) <= MAX_SKEW
    except (ValueError, TypeError):
        fresh = False
    if not fresh:
        raise _fail(401, "STALE_EVENT", "The event is too old.", "इवेंट पुराना है।")
    return _accept(event)


@router.post("/merchant/shop/events/{event_id}/done")
def done(event_id: int, m: dict[str, str] = Merchant) -> dict[str, bool]:
    with shop._db() as con:
        out = con.execute("UPDATE events SET handled_at=? WHERE id=? AND mid=?", (shop._now(), event_id, m["id"]))
        if out.rowcount == 0:
            raise _fail(404, "EVENT_NOT_FOUND", "No such alert.", "यह अलर्ट नहीं मिला।")
    return {"ok": True}


def simulator_on() -> bool:
    return os.getenv("BUDDY_SIMULATOR") == "1"


@router.get("/merchant/shop/simulator")
def simulator(m: dict[str, str] = Merchant) -> dict[str, bool]:
    return {"on": simulator_on()}


class SimulateIn(BaseModel):
    type: Literal["payment.received", "edi.bounced", "settlement.short", "chargeback.raised", "device.battery_low"]
    amount_paise: int = Field(default=50000, ge=0, le=udhaar.MAX_PAISE, strict=True)
    payer_phone: Optional[str] = Field(default=None, max_length=20)


@router.post("/merchant/shop/simulate")
def simulate(body: SimulateIn, m: dict[str, str] = Merchant) -> dict[str, Any]:
    """For demos only (BUDDY_SIMULATOR=1): behaves exactly like an event from the payments side."""
    if not simulator_on():
        raise _fail(403, "SIMULATOR_OFF", "The simulator is off.", "सिमुलेटर बंद है।")
    payload: dict[str, Any] = {"amount_paise": body.amount_paise}
    if body.payer_phone:
        payload["payer_phone"] = udhaar._phone(body.payer_phone)
    return _accept(Envelope(message_id=secrets.token_hex(12), type=body.type, merchant_phone=m["phone"],
                            sent_at=datetime.now(timezone.utc).isoformat(), payload=payload, signature=""))
