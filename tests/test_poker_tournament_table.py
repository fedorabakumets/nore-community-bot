import asyncio
import json
from pathlib import Path

import pytest
from test_miniapp import db  # noqa: F401

from community_bot import poker_api, poker_dec26
from community_bot import poker_tournament as tournament


class NodeEngine:
    async def request(self, payload):
        self.proc.stdin.write(json.dumps(payload).encode() + b"\n")
        await self.proc.stdin.drain()
        return json.loads(await self.proc.stdout.readline())


@pytest.mark.skipif(not poker_api.ENGINE.is_file(), reason="Build poker with npm run build to exercise the engine")
async def test_paid_table_is_isolated_and_never_touches_wallet_on_join(db, monkeypatch):  # noqa: F811
    await db.execute("""CREATE TABLE poker_dec26_entries (
        user_id INTEGER PRIMARY KEY, stack INTEGER NOT NULL, paid_at TEXT NOT NULL
    )""")
    for uid in (9, 10):
        await db.ensure_user(uid, telegram_name=str(uid))
        await db.execute("UPDATE users SET profile_name=?, age=25 WHERE user_id=?", (str(uid), uid))
    for uid in (7, 8, 9):
        await db.add_cookies(uid, 2000, "test")
        await poker_dec26.register(db, uid)
    async with db.connect() as conn:
        await conn.executescript(poker_api.SCHEMA)
    await db.execute("INSERT INTO feature_flags(key,enabled,updated_at) VALUES('games',1,'now') "
                     "ON CONFLICT(key) DO UPDATE SET enabled=1")
    monkeypatch.setattr(tournament, "event_day", lambda: False)
    engine = NodeEngine()
    engine.proc = await asyncio.create_subprocess_exec(
        "node", Path(poker_api.ENGINE), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
    )

    async def run(uid, kind, body=None, owner=False):
        async with db.connect() as conn:
            await conn.execute("BEGIN IMMEDIATE")
            result = await tournament.transition(conn, engine, uid, kind, body or {}, {"first_name": str(uid)},
                                                 owner=owner)
            if result[1] == 200:
                await conn.commit()
            return result

    try:
        assert (await run(10, "join"))[1] == 403
        assert (await run(7, "join"))[1] == 403
        monkeypatch.setattr(tournament, "event_day", lambda: True)
        assert (await run(99, "start", owner=True))[1] == 409
        for uid in (7, 8, 9):
            quote, status = await run(uid, "state")
            assert status == 200 and quote["joinable"]
            result, status = await run(uid, "join")
            assert status == 200 and result["snapshot"]["tournament"]
            assert all(p["stack"] == 1000 for p in result["snapshot"]["players"])
        first, _ = await run(7, "join")
        assert len(first["snapshot"]["players"]) == 3
        assert (await run(7, "start"))[1] == 403
        assert (await run(99, "start", owner=True)) == ({"started": True}, 200)
        assert (await run(99, "state", owner=True))[1] == 403
        for uid in (7, 8, 9):
            result, status = await run(uid, "state")
            snap = result["snapshot"]
            assert status == 200 and snap["tournamentStarted"]
            assert all(bool(p["hole"][0]) == (p["id"] == snap["viewerId"]) for p in snap["players"])
            assert (await run(uid, "command", {"command": {"type": "rebuy"}}))[1] == 403
            assert (await run(uid, "leave"))[1] == 403
            history = await db.list_transactions(uid, 10)
            assert [r["amount"] for r in history if r["kind"].startswith("poker_")] == [-1000]
        async with db.connect() as conn:
            assert (await poker_api.wallet_action(conn, engine, 10, "state", snap["code"], {}, {}))[1] == 404
        assert not await db.fetchone("SELECT 1 FROM poker_wallet_rooms")
        await db.add_cookies(10, 1000, "test")
        assert await poker_dec26.register(db, 10) == "Регистрация уже закрыта"
        assert (await db.get_user(10))["cookies"] == 1000
    finally:
        engine.proc.stdin.close()
        await engine.proc.wait()


def test_simultaneous_elimination_is_a_shared_place_not_a_random_payout():
    room = {
        "hand": {"street": "complete"},
        "players": [{"id": uid, "stack": chips, "name": uid} for uid, chips in [("A", 3000), ("B", 0), ("C", 0)]],
    }
    assert tournament.placements(room, [["B", "C"]]) == [
        {"place": 1, "name": "A"}, {"place": 2, "name": "B"}, {"place": 2, "name": "C"},
    ]
