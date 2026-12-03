"""The public open demo: no login, one shared sample shop, and nothing else is exposed."""
import auth


def test_demo_is_off_by_default(monkeypatch, tmp_path):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "d.db"))
    monkeypatch.delenv("BUDDY_DEMO", raising=False)
    from fastapi import HTTPException
    import pytest
    with pytest.raises(HTTPException) as e:
        auth.demo()
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        auth.current_merchant(None)
    assert e.value.status_code == 401


def test_demo_gives_the_sample_shop_without_login(monkeypatch, tmp_path):
    monkeypatch.setenv("UDHAAR_DB", str(tmp_path / "d.db"))
    monkeypatch.setenv("BUDDY_DEMO", "1")
    first = auth.demo()["merchant"]
    assert first["shop_name"] == "Sharma Electronics"
    assert auth.current_merchant(None)["id"] == auth.DEMO_ID
    assert auth.current_merchant("Bearer someone-elses-token")["id"] == auth.DEMO_ID
    with auth.connect() as con:
        assert con.execute("SELECT COUNT(*) FROM merchants").fetchone()[0] == 1
        assert con.execute("SELECT COUNT(*) FROM products WHERE mid=?", (auth.DEMO_ID,)).fetchone()[0] > 0
