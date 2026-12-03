"""Load the Sharma Electronics sample (data/seed) into one merchant account, for demos.

    python sample_shop.py 9000000001 --replace      # deletes that account's records first
"""
from __future__ import annotations

import csv
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import auth
import shop

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"
TABLES = ("entries", "customers", "moves", "products", "bills", "snoozes", "events")
# What was sold over the counter today in the demo
TODAY = (("Philips 10W LED Bulb (pack of 2)", 3), ("Xiaomi 33W USB-C Charger", 2), ("Tempered Glass Screen Guard", 6),
         ("Havells 4+1 Extension Board", 1))


def _rows(name: str) -> list[dict[str, str]]:
    with open(SEED / name, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load(phone: str, replace: bool = False) -> dict[str, int]:
    names = {r["customer_id"]: r["name"].replace(" (electrician)", "") for r in _rows("customers.csv")}
    latest = {r["customer_id"]: r for r in _rows("khata.csv")}  # the last row carries the balance
    items = _rows("inventory.csv")
    with shop._db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT id FROM merchants WHERE phone=?", (auth.clean_phone(phone),)).fetchone()
        if row is None:
            raise SystemExit("No account with that number. Sign up first.")
        mid = row["id"]
        if any(con.execute(f"SELECT 1 FROM {t} WHERE mid=? LIMIT 1", (mid,)).fetchone() for t in TABLES) and not replace:
            raise SystemExit("This account already has records. Pass --replace to delete them first.")
        for table in TABLES:
            con.execute(f"DELETE FROM {table} WHERE mid=?", (mid,))
        now = datetime.now(timezone.utc)
        sold = dict(TODAY)
        # for the demo: six of this TV arrived and one was sold two days ago
        demo_tv = next(r["name"] for r in items if "TV" in r["name"] and "Xiaomi" in r["name"])
        ids = {}
        for i, r in enumerate(items):
            pid = con.execute("INSERT INTO products (mid,name,price_paise,reorder_level,created_at) VALUES (?,?,?,?,?)",
                              (mid, r["name"], round(float(r["selling_price"]) * 100), int(r["reorder_point"]),
                               now.isoformat())).lastrowid
            ids[r["name"]] = (pid, round(float(r["selling_price"]) * 100))
            qty = 6 if r["name"] == demo_tv else int(r["stock_qty"]) + sold.get(r["name"], 0)  # today's sales bring it to the seed's stock
            if qty:
                con.execute("INSERT INTO moves (mid,product_id,type,qty,request_id,created_at) VALUES (?,?,'in',?,?,?)",
                            (mid, pid, qty, f"seed-in-{pid}", (now - timedelta(days=10)).isoformat()))
        for name, qty in TODAY:
            pid, price = ids[name]
            con.execute("INSERT INTO moves (mid,product_id,type,qty,amount_paise,request_id,created_at)"
                        " VALUES (?,?,'sale',?,?,?,?)", (mid, pid, qty, price * qty, f"seed-sale-{pid}", now.isoformat()))
        pid, price = ids[demo_tv]
        con.execute("INSERT INTO moves (mid,product_id,type,qty,amount_paise,request_id,created_at)"
                    " VALUES (?,?,'sale',1,?,?,?)", (mid, pid, price, f"seed-tv-{pid}", (now - timedelta(days=2)).isoformat()))
        owing = 0
        for cid_seed, r in latest.items():
            balance = float(r["balance_after"])
            if balance <= 0:
                continue
            cid = con.execute("INSERT INTO customers (mid,name,created_at) VALUES (?,?,?)",
                              (mid, names[cid_seed], now.isoformat())).lastrowid
            when = datetime.fromisoformat(r["timestamp"]).replace(tzinfo=timezone.utc)
            con.execute("INSERT INTO entries (mid,customer_id,type,amount_paise,request_id,created_at)"
                        " VALUES (?,?,'given',?,?,?)", (mid, cid, round(balance * 100), f"seed-udhaar-{cid}",
                                                        min(when, now).isoformat()))
            owing += 1
        con.execute("INSERT INTO bills (mid,name,amount_paise,due,request_id,created_at) VALUES (?,?,?,?,?,?)",
                    (mid, "Gaffar Market wholesaler", 450000, (shop.today() + timedelta(days=1)).isoformat(),
                     f"seed-bill-{mid}", now.isoformat()))
    return {"items": len(items), "udhaar_customers": owing}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    print(load(sys.argv[1], "--replace" in sys.argv[2:]))
