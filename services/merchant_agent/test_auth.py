"""Login: protected routes, wrong PIN lockout, invite code, session end, nothing secret stored in clear."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from test_udhaar import build_app, signup

NEW = {"phone": "9000000009", "pin": "482916", "shop_name": "Shop", "invite_code": "test-invite"}


@pytest.fixture
def anon(tmp_path, monkeypatch):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "udhaar.db"))
    monkeypatch.setenv("BUDDY_INVITE_CODE", "test-invite")
    return TestClient(build_app())


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nonsense"}, {"Authorization": "Basic x"}])
def test_udhaar_needs_a_valid_session(anon, headers):
    assert anon.get("/merchant/udhaar", headers=headers).status_code == 401
    assert anon.post("/merchant/udhaar/customers", json={"name": "A"}, headers=headers).status_code == 401


def test_login_then_logout_ends_the_session(anon):
    signup(anon)
    token = anon.post("/merchant/auth/login", json={"phone": "+91 90000 00001", "pin": "482916"}).json()["token"]
    h = {"Authorization": f"Bearer {token}"}
    assert anon.get("/merchant/udhaar", headers=h).status_code == 200
    anon.post("/merchant/auth/logout", headers=h)
    assert anon.get("/merchant/udhaar", headers=h).status_code == 401


def test_five_wrong_pins_lock_the_number_even_for_the_right_pin(anon):
    signup(anon)
    for _ in range(5):
        assert anon.post("/merchant/auth/login", json={"phone": "9000000001", "pin": "111222"}).status_code == 401
    assert anon.post("/merchant/auth/login", json={"phone": "9000000001", "pin": "482916"}).status_code == 429


def test_unknown_number_and_wrong_pin_look_the_same(anon):
    signup(anon)
    a = anon.post("/merchant/auth/login", json={"phone": "9000000001", "pin": "111222"})
    b = anon.post("/merchant/auth/login", json={"phone": "9000000777", "pin": "111222"})
    assert (a.status_code, a.json()) == (b.status_code, b.json())


def test_signup_needs_the_invite_code(anon, monkeypatch):
    assert anon.post("/merchant/auth/signup", json={**NEW, "invite_code": "guess"}).status_code == 403
    monkeypatch.delenv("BUDDY_INVITE_CODE")
    assert anon.post("/merchant/auth/signup", json={**NEW, "invite_code": ""}).status_code == 403


@pytest.mark.parametrize("pin", ["111111", "123456", "12345", "abcdef"])
def test_weak_or_malformed_pins_are_refused(anon, pin):
    assert anon.post("/merchant/auth/signup", json={**NEW, "pin": pin}).status_code == 422


def test_one_account_per_number(anon):
    assert anon.post("/merchant/auth/signup", json=NEW).status_code == 201
    assert anon.post("/merchant/auth/signup", json=NEW).status_code == 409


def test_pin_and_token_are_not_stored_in_clear(anon, tmp_path):
    token = signup(anon)["Authorization"].split()[1]
    dump = "\n".join(sqlite3.connect(tmp_path / "udhaar.db").iterdump())
    assert "482916" not in dump and token not in dump


@pytest.mark.parametrize("method,path", [("get", "/events"), ("post", "/reset"), ("get", "/merchant/khata-export"),
                                         ("get", "/merchant/followups"), ("post", "/merchant/query")])
def test_the_real_app_refuses_every_route_without_login(tmp_path, monkeypatch, method, path):
    import main
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "udhaar.db"))
    monkeypatch.setenv("BUDDY_REQUIRE_LOGIN", "1")
    client = TestClient(main.app)
    assert getattr(client, method)(path).status_code == 401
    assert client.get("/health").status_code == 200


def test_the_real_app_lets_a_logged_in_merchant_through(tmp_path, monkeypatch):
    import main
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "udhaar.db"))
    monkeypatch.setenv("BUDDY_REQUIRE_LOGIN", "1")
    monkeypatch.setenv("BUDDY_INVITE_CODE", "test-invite")
    client = TestClient(main.app)
    assert client.get("/events", headers=signup(client)).status_code == 200
