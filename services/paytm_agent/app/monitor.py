"""Paytm speaking first: watch the ledger and tell the merchant's Buddy when something is wrong.

Every few seconds this reads the same ledger the agent answers from. A new problem is sent to
Buddy's /a2a/event as a signed message (HMAC-SHA256 with a shared secret). Buddy only shows it;
nothing is changed on either side without the merchant's yes.

Off unless PAYTM_ALERTS=1. Needs BUDDY_EVENT_URL, ALERT_MERCHANT_PHONE and BUDDY_A2A_SECRET.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import threading
import urllib.request
from datetime import datetime, timezone
from typing import Any, Callable

from . import store

log = logging.getLogger("paytm_agent.monitor")


def detect(ledger: Any) -> list[tuple[str, str, int]]:
    """(event type, reference, amount in paise) for every problem open on the ledger right now."""
    found = []
    cb = ledger.chargeback
    if cb.hold_status == "HELD" and cb.evidence_status == "NONE":
        found.append(("chargeback.raised", cb.order_id, cb.amount_held_inr * 100))
    mandate = ledger.mandate
    if mandate.presentment_status == "RETURNED":
        found.append(("edi.bounced", mandate.last_return_date, mandate.amount_inr * 100))
    short = ledger.gross_inr - ledger.net_credit_inr
    if short > 0:
        found.append(("settlement.short", ledger.settlement_date, short * 100))
    return found


def sign(fields: dict[str, Any], secret: str) -> str:
    """Same canonical form as Buddy's events.py: sorted keys, no spaces, UTF-8."""
    body = json.dumps({k: v for k, v in fields.items() if k != "signature"}, sort_keys=True,
                      separators=(",", ":"), ensure_ascii=False)
    return hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()


def envelope(kind: str, ref: str, paise: int, phone: str, secret: str) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    # one id per problem per day, so Buddy drops repeats instead of showing the same alert again
    message_id = hashlib.sha256(f"{kind}|{ref}|{phone}|{now.date()}".encode()).hexdigest()[:32]
    event = {"message_id": message_id, "type": kind, "merchant_phone": phone, "sent_at": now.isoformat(),
             "payload": {"amount_paise": paise, "ref": ref}}
    event["signature"] = sign(event, secret)
    return event


def _post(url: str, event: dict[str, Any]) -> str:
    req = urllib.request.Request(url, json.dumps(event).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r).get("status", "")


def check_once(url: str, phone: str, secret: str, send: Callable[[str, dict], str] = _post) -> list[tuple[str, str]]:
    results = []
    for kind, ref, paise in detect(store.ledger):
        try:
            status = send(url, envelope(kind, ref, paise, phone, secret))
        except Exception as exc:  # noqa: BLE001  Buddy may be starting up: try again on the next round
            log.info("alert %s not delivered (%s)", kind, type(exc).__name__)
            status = "UNDELIVERED"
        if status == "ACCEPTED":
            log.info("alert sent to Buddy: %s %s", kind, ref)
        results.append((kind, status))
    return results


def start() -> threading.Event | None:
    url, phone = os.getenv("BUDDY_EVENT_URL", ""), os.getenv("ALERT_MERCHANT_PHONE", "")
    secret = os.getenv("BUDDY_A2A_SECRET", "")
    if os.getenv("PAYTM_ALERTS") != "1" or not (url and phone and len(secret) >= 16):
        return None
    every, stop = max(5, int(os.getenv("ALERT_EVERY_S", "20"))), threading.Event()

    def loop() -> None:
        while not stop.wait(every):
            check_once(url, phone, secret)

    threading.Thread(target=loop, name="paytm-monitor", daemon=True).start()
    log.info("watching the ledger every %ss", every)
    return stop
