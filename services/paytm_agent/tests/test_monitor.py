"""Paytm speaking first: what is detected, how it is signed, and that it stays off by default."""
from app import monitor, store


def test_detects_the_open_problems_on_the_sample_ledger():
    store.reset()
    kinds = {k for k, _, _ in monitor.detect(store.ledger)}
    assert kinds == {"chargeback.raised", "edi.bounced", "settlement.short"}


def test_a_released_hold_is_not_reported():
    store.reset()
    store.ledger.chargeback.hold_status = "RELEASED"
    assert "chargeback.raised" not in {k for k, _, _ in monitor.detect(store.ledger)}
    store.reset()


def test_events_are_signed_and_repeat_with_the_same_id():
    secret = "x" * 20
    a = monitor.envelope("edi.bounced", "2026-11-17", 50000, "9000000000", secret)
    b = monitor.envelope("edi.bounced", "2026-11-17", 50000, "9000000000", secret)
    assert a["message_id"] == b["message_id"]
    assert a["signature"] == monitor.sign(a, secret) != monitor.sign(a, "y" * 20)


def test_off_unless_switched_on(monkeypatch):
    monkeypatch.delenv("PAYTM_ALERTS", raising=False)
    assert monitor.start() is None


def test_an_unreachable_buddy_does_not_crash_the_watch():
    store.reset()

    def down(url, event):
        raise OSError("no route")

    assert {s for _, s in monitor.check_once("http://x", "9000000000", "x" * 20, down)} == {"UNDELIVERED"}
