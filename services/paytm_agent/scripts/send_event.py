"""Payments-side agent -> Buddy: sign one event and send it.

    BUDDY_A2A_SECRET=... python scripts/send_event.py --merchant 9000000001 --type edi.bounced --amount 500
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import secrets
import sys
import urllib.request
from datetime import datetime, timezone

TYPES = ["payment.received", "edi.bounced", "settlement.short", "chargeback.raised", "device.battery_low"]


def envelope(merchant_phone: str, kind: str, payload: dict, secret: str) -> dict:
    body = {"message_id": secrets.token_hex(12), "type": kind, "merchant_phone": merchant_phone,
            "sent_at": datetime.now(timezone.utc).isoformat(), "payload": payload}
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    body["signature"] = hmac.new(secret.encode(), canonical.encode(), hashlib.sha256).hexdigest()
    return body


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--merchant", required=True, help="merchant's 10-digit mobile number")
    ap.add_argument("--type", required=True, choices=TYPES)
    ap.add_argument("--amount", type=float, default=0, help="rupees")
    ap.add_argument("--payer-phone")
    ap.add_argument("--url", default="http://127.0.0.1:8003/a2a/event")
    args = ap.parse_args()
    secret = os.getenv("BUDDY_A2A_SECRET", "")
    if len(secret) < 16:
        print("Set BUDDY_A2A_SECRET (16+ characters), the same value Buddy has.", file=sys.stderr)
        return 2
    payload: dict = {"amount_paise": round(args.amount * 100)}
    if args.payer_phone:
        payload["payer_phone"] = args.payer_phone
    request = urllib.request.Request(args.url, method="POST", headers={"Content-Type": "application/json"},
                                     data=json.dumps(envelope(args.merchant, args.type, payload, secret)).encode())
    with urllib.request.urlopen(request, timeout=10) as response:
        print(response.read().decode())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
