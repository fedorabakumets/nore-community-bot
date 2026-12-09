import asyncio
import time
from types import SimpleNamespace

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from test_miniapp import db, signed  # noqa: F401

from community_bot import poker_dec26
from community_bot.miniapp import protection


async def test_tournament_link_requires_explicit_confirmation_and_preserves_old_entry(db, monkeypatch):  # noqa: F811
    await db.execute("""CREATE TABLE poker_dec26_entries (
        user_id INTEGER PRIMARY KEY, stack INTEGER NOT NULL, paid_at TEXT NOT NULL
    )""")
    await db.add_cookies(7, 1900, "test")
    await db.add_cookies(8, 900, "test")
    assert await poker_dec26.register(db, 8) == "Ты в списке! Списали 1 000 🍪. Твой стартовый стек — 1 000 фишек."
    monkeypatch.setattr(poker_dec26, "registration_open", lambda: True)
    app = web.Application(middlewares=[protection])
    app.update(db=db, settings=SimpleNamespace(bot_token="test-only", is_owner=lambda _: False), bot=None)
    app.router.add_get("/api/poker/tournament", poker_dec26.miniapp_tournament)
    app.router.add_post("/api/poker/tournament", poker_dec26.miniapp_tournament)
    path = "/api/poker/tournament"

    def headers(uid):
        return {"Authorization": "tma " + signed(uid=uid, date=int(time.time()))}

    async with TestClient(TestServer(app)) as client:
        assert (await client.get(path)).status == 401
        before = await (await client.get(path, headers=headers(7))).json()
        assert before.pop("organizer") is False
        assert type(before.pop("table_day")) is bool
        assert before == {"participants": 1, "enrolled": False, "balance": 2000, "price": 1000, "open": True}
        assert (await client.post(path, headers=headers(7), json={"confirm": "true"})).status == 400
        assert (await db.get_user(7))["cookies"] == 2000
        old_user = await (await client.post(path, headers=headers(8), json={"confirm": True})).json()
        assert old_user["enrolled"] and old_user["balance"] == 0
        results = await asyncio.gather(
            *(client.post(path, headers=headers(7), json={"confirm": True}) for _ in range(2))
        )
        assert all(r.status == 200 for r in results)
        for response in results:
            result = await response.json()
            assert result["participants"] == 2 and result["enrolled"] and result["balance"] == 1000
        monkeypatch.setattr(poker_dec26, "registration_open", lambda: False)
        assert (await client.post(path, headers=headers(7), json={"confirm": True})).status == 409
    ledger = await db.list_transactions(7, 10)
    assert [row["amount"] for row in ledger if row["kind"] == "poker_entry"] == [-1000]
