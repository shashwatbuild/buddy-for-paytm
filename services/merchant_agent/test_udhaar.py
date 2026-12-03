"""Udhaar: balances, repeats, overpayment, overdue rule, isolation, reminders and persistence."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import auth
import udhaar


def build_app():
    app = FastAPI()
    app.include_router(auth.router)
    app.include_router(udhaar.router)
    return app


def signup(client, phone="9000000001", shop="Sharma Electronics"):
    r = client.post("/merchant/auth/signup", json={"phone": phone, "pin": "482916", "shop_name": shop,
                                                   "invite_code": "test-invite"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "udhaar.db"))
    monkeypatch.setenv("BUDDY_INVITE_CODE", "test-invite")
    c = TestClient(build_app())
    c.headers.update(signup(c))
    return c


def add(client, name="Ramesh", **extra):
    return client.post("/merchant/udhaar/customers", json={"name": name, **extra}).json()["id"]


def entry(client, cid, kind, paise, rid):
    return client.post("/merchant/udhaar/entries",
                       json={"customer_id": cid, "type": kind, "amount_paise": paise, "request_id": rid})


def test_balance_is_credit_minus_payments(client):
    cid = add(client)
    entry(client, cid, "given", 450000, "req-0001")
    assert entry(client, cid, "received", 150000, "req-0002").json()["balance_paise"] == 300000
    s = client.get("/merchant/udhaar").json()
    assert (s["total_paise"], s["owing_count"]) == (300000, 1)


def test_same_request_twice_records_once(client):
    cid = add(client)
    entry(client, cid, "given", 50000, "req-dup-1")
    assert entry(client, cid, "given", 50000, "req-dup-1").json()["balance_paise"] == 50000
    assert entry(client, cid, "given", 99900, "req-dup-1").status_code == 409


def test_cannot_receive_more_than_owed(client):
    cid = add(client)
    entry(client, cid, "given", 10000, "req-0001")
    assert entry(client, cid, "received", 10001, "req-0002").status_code == 409


@pytest.mark.parametrize("paise", [0, -5, 10.5, "100"])
def test_bad_amounts_are_rejected(client, paise):
    assert entry(client, add(client), "given", paise, "req-bad-1").status_code == 422


def test_overdue_uses_the_oldest_unpaid_credit():
    now = datetime(2026, 12, 31, tzinfo=timezone.utc)
    ago = lambda d: (now - timedelta(days=d)).isoformat()
    rows = [{"type": "given", "amount_paise": 100, "created_at": ago(40)},
            {"type": "given", "amount_paise": 200, "created_at": ago(3)}]
    assert udhaar.position(rows, now) == (300, 40)
    rows.append({"type": "received", "amount_paise": 100, "created_at": ago(1)})
    assert udhaar.position(rows, now) == (200, 3)  # the old credit is cleared first


def test_double_tap_does_not_duplicate_a_customer(client):
    assert add(client, "Ramesh", phone="9876543210") == add(client, " ramesh ", phone="+91 98765 43210")


def test_merchants_cannot_touch_each_others_customers(client):
    cid = add(client)
    other = signup(client, phone="9000000002", shop="Other Shop")
    assert client.get(f"/merchant/udhaar/customers/{cid}", headers=other).status_code == 404
    r = client.post("/merchant/udhaar/entries", headers=other,
                    json={"customer_id": cid, "type": "given", "amount_paise": 100, "request_id": "req-other"})
    assert r.status_code == 404
    # a merchant id sent by the client is ignored: the session decides
    mine = client.get("/merchant/auth/me").json()["id"]
    assert client.get(f"/merchant/udhaar?mid={mine}", headers=other).json()["customers"] == []


def test_reminder_only_when_money_is_due(client):
    cid = add(client, phone="9876543210")
    url = f"/merchant/udhaar/customers/{cid}/reminder"
    assert client.post(url, json={}).status_code == 409
    entry(client, cid, "given", 450050, "req-0001")
    out = client.post(url, json={"lang": "hi"}).json()
    assert "₹4,500.50" in out["message"] and out["whatsapp_link"].startswith("https://wa.me/919876543210?text=")


def test_undo_removes_an_entry_but_never_goes_negative(client):
    cid = add(client)
    entry(client, cid, "given", 500, "req-0001")
    entry(client, cid, "received", 500, "req-0002")
    given, received = sorted(e["id"] for e in client.get(f"/merchant/udhaar/customers/{cid}").json()["entries"])
    assert client.post(f"/merchant/udhaar/entries/{given}/void").status_code == 409
    assert client.post(f"/merchant/udhaar/entries/{received}/void").json()["balance_paise"] == 500


def test_data_survives_a_restart(client):
    cid = add(client)
    entry(client, cid, "given", 700, "req-0001")
    again = TestClient(build_app())
    assert again.get("/merchant/udhaar", headers=dict(client.headers)).json()["total_paise"] == 700
