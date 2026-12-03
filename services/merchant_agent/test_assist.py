"""A2A events, typed/spoken entries, stock import, closing count, reorder and summary."""
import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import assist
import auth
import events
import shop
import udhaar
from test_udhaar import signup

S = "/merchant/shop"
SECRET = "test-secret-0123456789"

_spec = importlib.util.spec_from_file_location(
    "send_event", Path(__file__).resolve().parents[1] / "paytm_agent" / "scripts" / "send_event.py")
sender = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sender)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "a.db"))
    monkeypatch.setenv("BUDDY_INVITE_CODE", "test-invite")
    monkeypatch.setenv("BUDDY_A2A_SECRET", SECRET)
    app = FastAPI()
    for r in (auth.router, udhaar.router, shop.router, assist.router, events.router):
        app.include_router(r)
    c = TestClient(app)
    c.headers.update(signup(c))
    return c


def owe(client, name="Ramesh", paise=50000, phone="9876543210"):
    cid = client.post("/merchant/udhaar/customers", json={"name": name, "phone": phone}).json()["id"]
    client.post("/merchant/udhaar/entries",
                json={"customer_id": cid, "type": "given", "amount_paise": paise, "request_id": f"owe-{cid}-0001"})
    return cid


def item(client, name="Milk", qty=10, **extra):
    pid = client.post(f"{S}/products", json={"name": name, **extra}).json()["id"]
    if qty:
        client.post(f"{S}/products/{pid}/moves", json={"type": "in", "qty": qty, "request_id": f"stock-{pid}-001"})
    return pid


def send(client, kind="edi.bounced", payload=None, secret=SECRET, body=None):
    body = body or sender.envelope("9000000001", kind, payload or {"amount_paise": 50000}, secret)
    return client.post("/a2a/event", json=body, headers={"Authorization": ""}), body


def alerts(client):
    return client.get(f"{S}/today").json()["alerts"]


# ---- A2A events, using the payments side's own signer
def test_a_signed_event_becomes_one_alert_even_when_resent(client):
    first, body = send(client)
    assert first.json()["status"] == "ACCEPTED"
    assert send(client, body=body)[0].json()["status"] == "DUPLICATE"
    assert [a["kind"] for a in alerts(client)] == ["edi.bounced"]


def test_wrong_secret_changed_body_and_old_events_are_refused(client):
    assert send(client, secret="another-secret-000000")[0].status_code == 401
    _, body = send(client)
    assert send(client, body={**body, "message_id": "changed-0001"})[0].status_code == 401
    old = {**body, "message_id": "old-event-01", "sent_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()}
    old["signature"] = events.sign(old, SECRET)
    assert send(client, body=old)[0].status_code == 401


def test_events_are_off_without_a_secret(client, monkeypatch):
    monkeypatch.delenv("BUDDY_A2A_SECRET")
    assert send(client)[0].status_code == 403


def test_handled_alert_goes_away_and_only_for_its_owner(client):
    send(client)
    event_id = alerts(client)[0]["event_id"]
    other = signup(client, phone="9000000002", shop="Other")
    assert client.post(f"{S}/events/{event_id}/done", headers=other).status_code == 404
    client.post(f"{S}/events/{event_id}/done")
    assert alerts(client) == []


def test_payment_from_a_known_number_clears_udhaar_once(client):
    owe(client)
    r, body = send(client, "payment.received", {"amount_paise": 20000, "payer_phone": "9876543210"})
    assert r.json()["status"] == "MATCHED_UDHAAR"
    send(client, body=body)
    assert client.get("/merchant/udhaar").json()["total_paise"] == 30000


@pytest.mark.parametrize("payload", [{"amount_paise": 20000, "payer_phone": "9123456780"},
                                     {"amount_paise": 99000, "payer_phone": "9876543210"},
                                     {"amount_paise": 20000}])
def test_uncertain_payments_never_touch_udhaar(client, payload):
    owe(client)
    assert send(client, "payment.received", payload)[0].json()["status"] == "ACCEPTED"
    assert client.get("/merchant/udhaar").json()["total_paise"] == 50000


def test_simulator_is_off_unless_switched_on(client, monkeypatch):
    assert client.post(f"{S}/simulate", json={"type": "edi.bounced"}).status_code == 403
    monkeypatch.setenv("BUDDY_SIMULATOR", "1")
    assert client.post(f"{S}/simulate", json={"type": "edi.bounced"}).status_code == 200


# ---- understanding what the merchant says
@pytest.mark.parametrize("text,action,name,value", [
    ("Ramesh ko 500 udhaar", "given", "ramesh", "500"),
    ("रमेश को ५०० रुपये उधार", "given", "रमेश", "500"),
    ("Ramesh ko Rs 1,200 diye", "given", "ramesh", "1200"),
    ("Ramesh se 200 mile", "received", "ramesh", "200"),
    ("Ramesh ne 200 diye", "received", "ramesh", "200"),
    ("received 300 from Ramesh Kumar", "received", "ramesh kumar", "300"),
    ("2 milk bika", "sale", "milk", "2"),
    ("sold 3 charger", "sale", "charger", "3"),
    ("2 दूध बिके", "sale", "दूध", "2"),
    ("milk 10 aaya", "stock_in", "milk", "10"),
])
def test_understand(text, action, name, value):
    out = assist.understand(text)
    assert (out["action"], out["name"], out.get("amt") or out.get("qty")) == (action, name, value)


@pytest.mark.parametrize("text", ["hello", "what is the weather", "500", "Ramesh ko udhaar"])
def test_unclear_text_is_not_guessed(client, text):
    assert client.post(f"{S}/understand", json={"text": text}).status_code == 422


def test_proposal_saves_nothing(client):
    out = client.post(f"{S}/understand", json={"text": "Suresh ko 500 udhaar"}).json()
    assert (out["amount_paise"], out["id"]) == (50000, None)
    assert client.get("/merchant/udhaar").json()["customers"] == []


def test_two_similar_names_ask_which_one(client):
    owe(client, "Ramesh Kumar", phone="9876543210")
    owe(client, "Ramesh Gupta", phone="9876543211")
    assert client.post(f"{S}/understand", json={"text": "Ramesh se 100 mile"}).status_code == 409


def test_unknown_item_or_payer_is_refused(client):
    assert client.post(f"{S}/understand", json={"text": "2 bread bika"}).status_code == 404
    assert client.post(f"{S}/understand", json={"text": "Mohan se 100 mile"}).status_code == 404


# ---- import, count, reorder, summary
CSV = "name,qty,price,reorder,expiry\nMilk,10,60,3,2027-01-01\nBread,2,40,5,\n"


def test_import_previews_then_saves_once(client):
    ask = {"text": CSV, "request_id": "import-0001"}
    assert client.post(f"{S}/import", json=ask).json()["saved"] is False
    assert client.get(f"{S}/products").json() == []
    for _ in range(2):
        assert client.post(f"{S}/import", json={**ask, "commit": True}).json()["saved"] is True
    assert sorted((p["name"], p["stock"]) for p in client.get(f"{S}/products").json()) == [("Bread", 2), ("Milk", 10)]


def test_one_bad_line_saves_nothing(client):
    out = client.post(f"{S}/import", json={"text": CSV + "Eggs,many,,,\n", "commit": True, "request_id": "import-0002"}).json()
    assert out["saved"] is False and out["errors"] == ["Line 4: check name, numbers and date."]
    assert client.get(f"{S}/products").json() == []


def test_closing_count_records_the_difference(client):
    pid = item(client, qty=10)
    body = {"count": 7, "request_id": "count-0001"}
    assert client.post(f"{S}/products/{pid}/count", json=body).json()["stock"] == 7
    assert client.post(f"{S}/products/{pid}/count", json=body).json()["stock"] == 7
    assert client.post(f"{S}/products/{pid}/count", json={"count": 12, "request_id": "count-0002"}).json()["stock"] == 12


def test_reorder_lists_only_low_items(client):
    item(client, "Milk", qty=10, reorder_level=3)
    item(client, "Bread", qty=2, reorder_level=5)
    out = client.get(f"{S}/reorder").json()
    assert out["items"] == [{"name": "Bread", "stock": 2, "suggest": 8}] and "- Bread: 8" in out["message"]


def test_brief_uses_the_records(client):
    owe(client, paise=45000)
    assert "Total udhaar pending: ₹450" in client.get(f"{S}/brief").json()["message"]


# ---- asking Buddy, replying to customers, owner tools
def ask(client, text, lang="en"):
    return client.post(f"{S}/ask", json={"text": text, "lang": lang}).json()


def test_questions_are_answered_from_the_records(client):
    owe(client, paise=45000)
    item(client, "Milk", qty=2, reorder_level=3, price_paise=6000)
    assert "₹450" in ask(client, "how much udhaar is pending?")["answer"]
    assert ask(client, "Ramesh ka udhaar kitna hai")["answer"] == "Ramesh owes ₹450."
    assert ask(client, "milk kitna bacha")["answer"] == "Milk: 2 left."
    assert "Milk 2" in ask(client, "what stock is low")["answer"]
    assert "₹0" in ask(client, "aaj ki sale")["answer"]
    assert "No bills" in ask(client, "any bills?")["answer"]


def test_an_entry_in_chat_is_only_proposed(client):
    out = ask(client, "Ramesh ko 500 udhaar")
    assert out["proposal"]["action"] == "given"
    assert client.get("/merchant/udhaar").json()["customers"] == []


@pytest.mark.parametrize("text", [
    "Yesterday's sales were ₹1,00,000 but the bank got ₹95,840 — where was ₹4,160 deducted?",
    "Why is my settlement lower?", "I returned the Soundbox but ₹149 rent is still being charged",
    "My ₹500 loan EDI failed", "ग्राहक को ₹6,500 वापस करने हैं", "hello"])
def test_payment_problems_are_left_to_the_other_agents(client, text):
    assert ask(client, text) == {"handled": False}


def test_customer_reply_uses_price_and_stock_but_no_private_data(client):
    owe(client, "Suresh")
    item(client, "Milk", qty=7, price_paise=6000)
    out = client.post(f"{S}/support/reply", json={"message": "do you have milk? what about Suresh's udhaar"}).json()
    assert "Milk is available at ₹60." in out["message"]
    assert "Suresh" not in out["message"] and "7" not in out["message"]


def test_pin_reset_ends_sessions_and_backup_copies_the_records(client, tmp_path):
    import admin
    owe(client)
    pin = admin.reset_pin("9000000001")
    assert client.get("/merchant/udhaar").status_code == 401
    assert client.post("/merchant/auth/login", json={"phone": "9000000001", "pin": pin}).status_code == 200
    import sqlite3
    copy = admin.backup(str(tmp_path / "bk"))
    assert sqlite3.connect(copy).execute("SELECT count(*) FROM customers").fetchone()[0] == 1


def test_customer_question_matches_the_words_they_use(client):
    item(client, "Philips 10W LED Bulb (pack of 2)", qty=5, price_paise=25000)
    item(client, "Usha 400mm Table Fan", qty=2, price_paise=205000)
    out = client.post(f"{S}/support/reply", json={"message": "LED bulb hai?"}).json()["message"]
    assert "Philips 10W LED Bulb" in out and "Fan" not in out


def test_sample_shop_loads_and_asks_before_replacing(client):
    import sample_shop
    owe(client)
    with pytest.raises(SystemExit):
        sample_shop.load("9000000001")
    out = sample_shop.load("9000000001", replace=True)
    assert out["items"] == 39 and out["udhaar_customers"] > 0
    names = [c["name"] for c in client.get("/merchant/udhaar").json()["customers"]]
    assert "Ramesh" not in names and "Pooja Kapoor" in names
    assert client.get(f"{S}/today").json()["sales_paise"] > 0


@pytest.mark.parametrize("question", ["why are there 5 TVs instead of 6?", "TV 6 se 5 kyun ho gaya", "when was the tv sold"])
def test_a_missing_unit_is_explained_with_its_date(client, question):
    import sample_shop
    sample_shop.load("9000000001", replace=True)
    out = ask(client, question)
    assert "Xiaomi" in out["history"]["name"] and "TV" in out["history"]["name"]
    assert (out["history"]["stock"], out["history"]["received"]) == (5, 6)
    assert "1 was sold on " in out["answer"]


def test_an_unclear_item_asks_which_one(client):
    item(client, "Usha Table Fan")
    item(client, "Crompton Ceiling Fan")
    assert ask(client, "why is the fan less?")["answer"].startswith("Which one:")
