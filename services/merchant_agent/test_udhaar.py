"""Udhaar: balances, repeats, overpayment, overdue rule, isolation, reminders and persistence."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import udhaar


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "udhaar.db"))
    app = FastAPI()
    app.include_router(udhaar.router)
    return TestClient(app)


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
    assert client.get(f"/merchant/udhaar/customers/{cid}?mid=OTHER").status_code == 404
    r = client.post("/merchant/udhaar/entries", json={"mid": "OTHER", "customer_id": cid, "type": "given",
                                                      "amount_paise": 100, "request_id": "req-other"})
    assert r.status_code == 404
    assert client.get("/merchant/udhaar?mid=OTHER").json()["customers"] == []


def test_reminder_only_when_money_is_due(client):
    cid = add(client, phone="9876543210")
    url = f"/merchant/udhaar/customers/{cid}/reminder"
    assert client.post(url, json={}).status_code == 409
    entry(client, cid, "given", 450050, "req-0001")
    out = client.post(url, json={"lang": "hi", "shop_name": "Sharma Electronics"}).json()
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
    again = FastAPI()
    again.include_router(udhaar.router)
    assert TestClient(again).get("/merchant/udhaar").json()["total_paise"] == 700
