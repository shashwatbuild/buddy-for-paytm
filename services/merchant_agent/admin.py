"""Owner's tools, run on the server itself (no web route on purpose).

    python admin.py reset-pin 9000000001     # sets a new random PIN, ends that shop's sessions
    python admin.py backup backups/          # a consistent copy of the database
"""
from __future__ import annotations

import secrets
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

import auth


def reset_pin(phone: str) -> str:
    pin = f"{secrets.randbelow(900000) + 100000}"
    salt = secrets.token_bytes(16)
    with auth.connect() as con:
        row = con.execute("SELECT id FROM merchants WHERE phone=?", (auth.clean_phone(phone),)).fetchone()
        if row is None:
            raise SystemExit("No account with that number.")
        con.execute("UPDATE merchants SET pin_salt=?, pin_hash=? WHERE id=?", (salt, auth._hash(pin, salt), row["id"]))
        con.execute("DELETE FROM sessions WHERE merchant_id=?", (row["id"],))
        con.execute("DELETE FROM attempts WHERE key=?", (f"login:{auth.clean_phone(phone)}",))
    return pin


def backup(folder: str) -> Path:
    target = Path(folder) / f"buddy-{datetime.now():%Y%m%d-%H%M%S}.db"
    target.parent.mkdir(parents=True, exist_ok=True)
    source, copy = sqlite3.connect(auth.db_path()), sqlite3.connect(target)
    try:
        source.backup(copy)
    finally:
        copy.close()
        source.close()
    target.chmod(0o600)  # it holds customers' names and numbers
    return target


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("reset-pin", "backup"):
        raise SystemExit(__doc__)
    if sys.argv[1] == "reset-pin":
        print("New PIN (tell the merchant, it is not stored):", reset_pin(sys.argv[2]))
    else:
        print("Saved", backup(sys.argv[2]))
