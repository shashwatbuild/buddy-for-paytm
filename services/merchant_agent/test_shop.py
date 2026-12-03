"""Stock, expiry, sales, bills, alerts, today's summary and export."""
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

import auth
import shop
import udhaar
from fastapi import FastAPI
from test_udhaar import signup

S = "/merchant/shop"


def build():
    app = FastAPI()
    for r in (auth.router, udhaar.router, shop.router):
        app.include_router(r)
    return app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "shop.db"))
    monkeypatch.setenv("BUDDY_INVITE_CODE", "test-invite")
    c = TestClient(build())
    c.headers.update(signup(c))
    return c


def item(client, name="Charger", **extra):
    return client.post(f"{S}/products", json={"name": name, **extra}).json()["id"]


def move(client, pid, kind, qty, rid, **extra):
    return client.post(f"{S}/products/{pid}/moves", json={"type": kind, "qty": qty, "request_id": rid, **extra})


def bill(client, days, rid="bill-0001", name="Supplier"):
    return client.post(f"{S}/bills", json={"name": name, "amount_paise": 450000, "request_id": rid,
                                           "due": (shop.today() + timedelta(days=days)).isoformat()}).json()


def kinds(client):
    return sorted(a["kind"] for a in client.get(f"{S}/today").json()["alerts"])


def test_stock_goes_up_and_down_and_cannot_go_below_zero(client):
    pid = item(client, price_paise=25000)
    move(client, pid, "in", 10, "move-001")
    assert move(client, pid, "sale", 3, "move-002").json()["stock"] == 7
    assert move(client, pid, "sale", 8, "move-003").status_code == 409
    assert client.get(f"{S}/today").json()["sales_paise"] == 75000


def test_a_repeated_sale_counts_once(client):
    pid = item(client)
    move(client, pid, "in", 5, "move-001")
    move(client, pid, "sale", 2, "move-002")
    assert move(client, pid, "sale", 2, "move-002").json()["stock"] == 3
    assert move(client, pid, "sale", 1, "move-002").status_code == 409


def test_sales_use_the_earliest_expiry_first(client):
    pid = item(client, "Milk")
    later = (shop.today() + timedelta(days=90)).isoformat()
    soon = (shop.today() + timedelta(days=5)).isoformat()
    move(client, pid, "in", 4, "move-001", expiry=later)
    move(client, pid, "in", 3, "move-002", expiry=soon)
    assert client.get(f"{S}/products").json()[0]["expiring"] == 3
    out = move(client, pid, "sale", 3, "move-003").json()
    assert (out["expiring"], out["stock"], out["next_expiry"]) == (0, 4, later)


def test_expired_and_low_stock_alerts(client):
    pid = item(client, "Bread", reorder_level=5)
    move(client, pid, "in", 2, "move-001", expiry=(shop.today() - timedelta(days=1)).isoformat())
    assert kinds(client) == ["expired", "low_stock"]


@pytest.mark.parametrize("days,expected", [(4, []), (3, ["bill"]), (0, ["bill"]), (-2, ["bill"])])
def test_bill_alert_window(client, days, expected):
    bill(client, days)
    assert kinds(client) == expected


def test_paid_bills_stop_alerting_and_repeats_are_ignored(client):
    bill(client, 1)
    rows = bill(client, 1)
    assert len(rows) == 1
    client.post(f"{S}/bills/{rows[0]['id']}/paid")
    assert kinds(client) == []


def test_snooze_hides_an_alert_for_today_only(client, monkeypatch):
    bill(client, 1)
    key = client.get(f"{S}/today").json()["alerts"][0]["key"]
    client.post(f"{S}/alerts/snooze", json={"key": key})
    assert kinds(client) == []
    real = shop.today()
    monkeypatch.setattr(shop, "today", lambda: real + timedelta(days=1))
    assert kinds(client) == ["bill"]


def test_undo_takes_back_the_last_entry(client):
    pid = item(client)
    move(client, pid, "in", 5, "move-001")
    move(client, pid, "sale", 2, "move-002")
    assert client.post(f"{S}/products/{pid}/undo").json()["stock"] == 5
    assert client.post(f"{S}/products/{pid}/undo").json()["stock"] == 0
    assert client.post(f"{S}/products/{pid}/undo").status_code == 409


def test_merchants_cannot_see_or_change_each_others_shop(client):
    pid = item(client)
    rows = bill(client, 1)
    other = signup(client, phone="9000000002", shop="Other")
    assert client.get(f"{S}/products", headers=other).json() == []
    assert client.get(f"{S}/today", headers=other).json()["alerts"] == []
    assert client.post(f"{S}/products/{pid}/moves", headers=other,
                       json={"type": "in", "qty": 1, "request_id": "move-xyz"}).status_code == 404
    assert client.post(f"{S}/bills/{rows[0]['id']}/paid", headers=other).status_code == 404


def test_every_shop_route_needs_login(client):
    for path in ("/products", "/bills", "/today", "/export.csv"):
        assert client.get(S + path, headers={"Authorization": ""}).status_code == 401


def test_export_lists_records_and_defuses_formulas(client):
    pid = item(client, "=HYPERLINK(1)")
    move(client, pid, "in", 2, "move-001")
    text = client.get(f"{S}/export.csv").content.decode("utf-8-sig")
    assert "stock received,'=HYPERLINK(1),2,0.00" in text


def test_tally_file_is_well_formed_and_balanced(client):
    import xml.etree.ElementTree as ET
    cid = client.post("/merchant/udhaar/customers", json={"name": "A & <B>"}).json()["id"]
    client.post("/merchant/udhaar/entries",
                json={"customer_id": cid, "type": "given", "amount_paise": 45050, "request_id": "tally-0001"})
    root = ET.fromstring(client.get(f"{S}/export.xml").content)
    assert [e.text for e in root.iter("AMOUNT")] == ["-450.50", "450.50"]
    assert [e.text for e in root.iter("LEDGERNAME")] == ["A & <B>", "Sales"]


def test_suggestions_match_the_price_and_the_stock(client):
    milk, bread = item(client, "Milk", price_paise=6000), item(client, "Bread", price_paise=4000)
    move(client, milk, "in", 5, "move-001")
    move(client, bread, "in", 1, "move-002")
    assert [(s["name"], s["qty"]) for s in client.get(f"{S}/suggest?amount_paise=12000").json()] == [("Milk", 2)]
    assert client.get(f"{S}/suggest?amount_paise=12345").json() == []


def test_undo_exactly_the_entry_that_was_written(client):
    pid = item(client)
    move(client, pid, "in", 10, "move-001")
    first = move(client, pid, "sale", 2, "move-002").json()["move_id"]
    move(client, pid, "sale", 3, "move-003")
    for _ in range(2):  # a second tap changes nothing
        assert client.post(f"{S}/moves/{first}/void").json()["stock"] == 7
    other = signup(client, phone="9000000002", shop="Other")
    assert client.post(f"{S}/moves/{first}/void", headers=other).status_code == 404


def test_undo_never_leaves_negative_stock(client):
    pid = item(client)
    stock_in = move(client, pid, "in", 5, "move-001").json()["move_id"]
    move(client, pid, "sale", 4, "move-002")
    assert client.post(f"{S}/moves/{stock_in}/void").status_code == 409


def test_udhaar_entry_id_can_be_undone(client):
    cid = client.post("/merchant/udhaar/customers", json={"name": "Ramesh"}).json()["id"]
    body = {"customer_id": cid, "type": "given", "amount_paise": 500, "request_id": "undo-0001"}
    eid = client.post("/merchant/udhaar/entries", json=body).json()["entry_id"]
    assert client.post("/merchant/udhaar/entries", json=body).json()["entry_id"] == eid
    assert client.post(f"/merchant/udhaar/entries/{eid}/void").json()["balance_paise"] == 0
