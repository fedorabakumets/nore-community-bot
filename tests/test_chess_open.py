import hashlib
import hmac
import json
import shutil
import time
from types import SimpleNamespace
from urllib.parse import urlencode

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from community_bot import chess_api
from community_bot.database import Database
from community_bot.miniapp import protection


def auth(uid):
    fields = {"user": json.dumps({"id": uid}), "auth_date": str(int(time.time()))}
    signed = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", b"test-token", hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, signed.encode(), hashlib.sha256).hexdigest()
    return {"Authorization": "tma " + urlencode(fields)}


async def test_two_people_and_anonymous(tmp_path, monkeypatch):
    db = Database(tmp_path / "chess.sqlite")
    await db.initialize()
    app = web.Application(middlewares=[protection])
    app["settings"] = SimpleNamespace(bot_token="test-token")
    app["db"] = db
    chess_api.register(app)

    async def verify(history, move):
        assert history == []
        return ({"illegal": True} if move["to"] != "e4" else {
            "fen": "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
            "san": "e4", "end": None,
        })

    monkeypatch.setattr(chess_api, "adjudicate", verify)
    async with TestClient(TestServer(app)) as client:
        assert (await client.get("/api/chess")).status == 401
        first = await client.post("/api/chess", json={}, headers=auth(7))
        assert first.status == 200
        code = (await first.json())["room"]["id"]
        assert (await (await client.post("/api/chess", json={}, headers=auth(7))).json())["room"]["id"] == code
        url = "/api/chess/" + code
        assert (await (await client.get(url, headers=auth(8))).json())["color"] is None
        join = await client.post(url, json={"action": "join"}, headers=auth(8))
        assert (await join.json())["color"] == "b"
        assert (await client.get(url, headers=auth(9))).status == 403
        move = {"action": "move", "from": "e2", "to": "e4", "version": 0}
        assert (await client.post(url, json=move, headers=auth(8))).status == 409
        assert (await client.post(url, json={**move, "to": "e5"}, headers=auth(7))).status == 422
        played = await (await client.post(url, json=move, headers=auth(7))).json()
        assert played["history"] == ["e4"] and played["version"] == 1
        assert (await client.post(url, json=move, headers=auth(7))).status == 409
        assert (await (await client.get(url, headers=auth(8))).json())["fen"] == played["fen"]
        assert (await (await client.get("/api/chess", headers=auth(8))).json())["room"]["id"] == code
        resigned = await (await client.post(url, json={"action": "resign"}, headers=auth(8))).json()
        assert resigned["end"] == {"reason": "resign", "winner": "w"}


@pytest.mark.skipif(not shutil.which("deno"), reason="production Deno binary not installed")
async def test_actual_rules_engine():
    mate = await chess_api.adjudicate(["f3", "e5", "g4"], {"from": "d8", "to": "h4"})
    assert mate["san"] == "Qh4#" and mate["end"] == {"reason": "mate", "winner": "b"}
    illegal = await chess_api.adjudicate([], {"from": "a1", "to": "a8"})
    assert illegal == {"illegal": True}
    castle = await chess_api.adjudicate(
        ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6"], {"from": "e1", "to": "g1"},
    )
    assert castle["san"] == "O-O" and castle["fen"].split()[0].endswith("RNBQ1RK1")
    ep = await chess_api.adjudicate(["e4", "a6", "e5", "d5"], {"from": "e5", "to": "d6"})
    assert ep["san"] == "exd6"
    repeat = await chess_api.adjudicate(
        ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1"], {"from": "f6", "to": "g8"},
    )
    assert repeat["end"] == {"reason": "repetition"}


async def test_timed_game_counts_only_active_player_and_expires_once(tmp_path, monkeypatch):
    db = Database(tmp_path / "clock.sqlite")
    await db.initialize()
    await db.ensure_user(7, telegram_name="Лёня")
    await db.ensure_user(8, telegram_name="Маша")
    await db.update_profile(8, "profile_name", "Мария")
    # Start with exactly a legacy schema to exercise additive migration.
    async with db.connect() as conn:
        await conn.executescript(chess_api.SCHEMA)
        await conn.execute(
            "INSERT INTO chess_rooms(id,white,fen,touched) VALUES(?,?,?,unixepoch())",
            ("a" * 24, 99, chess_api.START),
        )
        await conn.commit()
    app = web.Application(middlewares=[protection])
    app["settings"] = SimpleNamespace(bot_token="test-token")
    app["db"] = db
    chess_api.register(app)
    now = 1_000_000
    monkeypatch.setattr(chess_api, "now_ms", lambda: now)

    async def verify(history, move):
        assert history == [] and move["from"] == "e2"
        return {"fen": chess_api.START.replace(" w ", " b "), "san": "e4", "end": None}

    monkeypatch.setattr(chess_api, "adjudicate", verify)
    async with TestClient(TestServer(app)) as client:
        old = await (await client.get("/api/chess", headers=auth(99))).json()
        assert old["room"]["minutes"] == 0
        assert (await client.post("/api/chess", json={"minutes": True}, headers=auth(7))).status == 400
        created = await (await client.post("/api/chess", json={"minutes": 3}, headers=auth(7))).json()
        url = "/api/chess/" + created["room"]["id"]
        assert created["room"]["players"] == {"w": "Лёня", "b": None}
        assert created["room"]["clock"] == {"w": 180_000, "b": 180_000, "active": None}
        now += 86_400_000  # The host can wait without using any of their time.
        joined = await (await client.post(url, json={"action": "join"}, headers=auth(8))).json()
        assert joined["players"] == {"w": "Лёня", "b": "Мария"}
        assert joined["clock"] == {"w": 180_000, "b": 180_000, "active": "w"}
        now += 12_345
        move = {"action": "move", "from": "e2", "to": "e4", "version": 0}
        played = await (await client.post(url, json=move, headers=auth(7))).json()
        assert played["clock"] == {"w": 167_655, "b": 180_000, "active": "b"}
        now += 179_500
        almost = await (await client.get(url, headers=auth(8))).json()
        assert almost["clock"] == {"w": 167_655, "b": 500, "active": "b"}
        now += 500
        flagged = await (await client.post(
            url, json={**move, "from": "e7", "to": "e5", "version": 1}, headers=auth(8),
        )).json()
        assert flagged["end"] == {"reason": "timeout", "winner": "w"}
        assert flagged["clock"] == {"w": 167_655, "b": 0, "active": None}
        assert flagged["history"] == ["e4"] and flagged["version"] == 2
        again = await (await client.get(url, headers=auth(7))).json()
        assert again["end"] == flagged["end"] and again["version"] == 2
        assert (await (await client.get("/api/chess", headers=auth(7))).json())["room"] is None
