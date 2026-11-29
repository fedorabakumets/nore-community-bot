"""Integration checks against the real poker subprocess and a disposable wallet."""
import asyncio
import json
import secrets
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from community_bot import poker_api as poker
from community_bot.database import Database


@pytest.fixture
async def wallet(tmp_path, monkeypatch):
    if not poker.ENGINE.exists():
        pytest.skip("Build poker/dist before running wallet integration tests")
    db = Database(tmp_path / "poker.sqlite3")
    await db.initialize()
    async with db.connect() as conn:
        await conn.executescript(poker.SCHEMA)
        await conn.commit()
    for uid in (1, 2, 3):
        await db.ensure_user(uid, telegram_name=f"Player {uid}")
        await db.add_cookies(uid, 100, "fixture")

    async def unrestricted(*args, **kwargs):
        return ""

    monkeypatch.setattr(poker, "stake_restriction", unrestricted)
    engine = poker.PokerEngine()
    try:
        yield db, engine
    finally:
        await engine.close()


async def call(wallet, uid, kind, code=None, body=None, *, is_admin=False):
    db, engine = wallet
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        result, status = await poker.wallet_action(
            conn, engine, uid, kind, code, body or {}, {"first_name": str(uid)}, is_admin=is_admin,
        )
        await conn.commit()
    return result, status


async def balance(wallet, uid):
    return (await wallet[0].get_user(uid))["cookies"]


async def command(wallet, uid, view, action):
    return await call(wallet, uid, "command", view["code"], {
        "commandId": secrets.token_hex(16), "expectedVersion": view["version"], "command": action,
    })


async def test_wallet_round_restart_and_cashout(wallet):
    created, status = await call(wallet, 1, "create", body={"buyIn": 20})
    assert status == 200
    code = created["snapshot"]["code"]
    assert await balance(wallet, 1) == 80
    assert "privateRoom" not in created
    repeated, _ = await call(wallet, 1, "create", body={"buyIn": 50})
    assert repeated["snapshot"]["code"] == code
    assert await balance(wallet, 1) == 80
    preview, _ = await call(wallet, 2, "state", code)
    assert preview == {"snapshot": None, "joinable": True, "buyIn": 20}
    joined, status = await call(wallet, 2, "join", code)
    assert status == 200
    assert await balance(wallet, 2) == 80
    await call(wallet, 2, "join", code)
    assert await balance(wallet, 2) == 80

    current, _ = await call(wallet, 1, "state", code)
    started, status = await command(wallet, 1, current["snapshot"], {"type": "start"})
    assert status == 200
    view = started["snapshot"]
    assert view["hand"]["street"] == "preflop"
    assert "deck" not in view["hand"]
    assert all(card is None for p in view["players"] if p["id"] != view["viewerId"] for card in p["hole"])
    with pytest.raises(ValueError, match="конца раздачи"):
        await call(wallet, 1, "leave", code)

    await wallet[1].close()
    restored, status = await call(wallet, 1, "state", code)
    assert status == 200 and restored["snapshot"]["hand"]["id"] == view["hand"]["id"]
    for uid in (1, 2):
        await wallet[0].set_bot_state(f"likes_sent_day:{uid}", "used")
        await wallet[0].set_bot_state(f"nora_ai_daily:{uid}", "keep")
    folded, status = await command(wallet, 1, restored["snapshot"], {"type": "poker", "action": {"type": "fold"}})
    assert status == 200 and folded["snapshot"]["hand"]["street"] == "complete"
    for uid in (1, 2):
        assert await wallet[0].get_bot_state(f"likes_sent_day:{uid}") is None
        assert await wallet[0].get_bot_state(f"nora_ai_daily:{uid}") == "keep"
    await wallet[0].set_bot_state("likes_sent_day:1", "new")
    await call(wallet, 1, "state", code)
    assert await wallet[0].get_bot_state("likes_sent_day:1") == "new"
    denied, status = await command(wallet, 1, folded["snapshot"], {"type": "rebuy"})
    assert status == 400
    stacks = {p["id"]: p["stack"] for p in folded["snapshot"]["players"]}
    assert sum(stacks.values()) == 40
    for uid in (1, 2):
        left, status = await call(wallet, uid, "leave", code)
        assert status == 200 and left["left"]
    assert await balance(wallet, 1) + await balance(wallet, 2) == 200
    assert (await call(wallet, 1, "leave", code))[0]["returned"] == 0
    assert await balance(wallet, 1) + await balance(wallet, 2) == 200


async def test_expiry_refunds_unfinished_round(wallet):
    created, _ = await call(wallet, 1, "create", body={"buyIn": 20})
    code = created["snapshot"]["code"]
    await call(wallet, 2, "join", code)
    current, _ = await call(wallet, 1, "state", code)
    started, status = await command(wallet, 1, current["snapshot"], {"type": "start"})
    assert status == 200 and started["snapshot"]["pot"] == 3
    db = wallet[0]
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        await conn.execute("UPDATE poker_wallet_rooms SET updated=0")
        await poker.expire_rooms(conn, time.time())
        await poker.expire_rooms(conn, time.time())
        await conn.commit()
    assert await balance(wallet, 1) == await balance(wallet, 2) == 100


async def test_unfunded_entry_and_engine_failure(wallet):
    with pytest.raises(ValueError, match="балансе"):
        await call(wallet, 1, "create", body={"buyIn": 101})
    assert await balance(wallet, 1) == 100

    class FailedEngine:
        async def request(self, payload):
            return {"status": 503, "error": "Unavailable"}

    result, status = await call((wallet[0], FailedEngine()), 1, "create", body={"buyIn": 20})
    assert status == 503
    assert await balance(wallet, 1) == 100
    assert (await call(wallet, 1, "me"))[0]["code"] is None


async def test_practice_closed_and_bots_disabled(wallet):
    for admin in (False, True):
        _, status = await call(wallet, 1, "create", body={"buyIn": 100, "practice": True}, is_admin=admin)
        assert status == 403
        assert await balance(wallet, 1) == 100
    normal, status = await call(wallet, 1, "create", body={"buyIn": 20})
    assert status == 200
    view = normal["snapshot"]
    result = await call(wallet, 1, "command", view["code"], {
        "commandId": secrets.token_hex(16), "expectedVersion": view["version"],
        "command": {"type": "addBot", "style": "balanced"},
    }, is_admin=True)
    assert result[1] == 400
    assert await balance(wallet, 1) == 80


async def test_public_invitation_membership_and_cooldown(wallet):
    created, status = await call(wallet, 1, "create", body={"buyIn": 20})
    assert status == 200
    code = created["snapshot"]["code"]
    assert (await call(wallet, 2, "invite", code))[1] == 403
    assert (await call(wallet, 1, "invite", code))[1] == 200
    assert (await call(wallet, 1, "invite", code))[1] == 429
    assert (await call(wallet, 2, "join", code))[1] == 200
    assert (await call(wallet, 2, "invite", code))[1] == 429
    assert await balance(wallet, 1) == 80
    assert await balance(wallet, 2) == 80


async def test_friend_lobby_is_atomic_private_and_idempotent(wallet):
    db, engine = wallet
    with pytest.raises(ValueError, match="друзьям"):
        await call(wallet, 1, "create", body={"friend": 2})
    assert await balance(wallet, 1) == 100
    await db.execute("INSERT INTO mini_friendships VALUES(1,2,1,'accepted','friend','now','now',0,0)")
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="test_nora")),
        send_rich_message=AsyncMock(return_value=SimpleNamespace(message_id=31)),
    )
    class Request(dict):
        path = "/api/poker/rooms"
        method = "POST"
        match_info = {}
        app = {"db": db, "bot": bot, "settings": SimpleNamespace(community_chat_id=-100), poker.ENGINE_KEY: engine}
        content = SimpleNamespace(readexactly=AsyncMock(side_effect=asyncio.IncompleteReadError(b'{"friend":2}', 4097)))

    response = await poker.action(Request(actor={"id": 1}))
    assert response.status == 200
    created = json.loads(response.body)
    assert set(created) == {"code"}
    code = created["code"]
    bot.send_rich_message.assert_awaited_once()
    sent = bot.send_rich_message.call_args
    assert sent.args == (2,)
    assert sent.kwargs["rich_message"].blocks[1].buttons[1].url.endswith(f"nora_inv_poker_2_{code}")
    assert await call(wallet, 1, "create", body={"friend": 2}) == ({"code": code}, 200)
    assert (await db.fetchone("SELECT COUNT(*) n FROM notify_inbox WHERE user_id=2"))["n"] == 1
    assert await balance(wallet, 1) == 95
    assert await balance(wallet, 2) == 100
    assert (await call(wallet, 3, "state", code))[1] == 404
    assert (await call(wallet, 3, "join", code))[1] == 404
    assert (await call(wallet, 1, "link", code))[1] == 403
    assert (await call(wallet, 1, "invite", code))[1] == 403
    assert (await call(wallet, 1, "state", code))[0]["snapshot"]["friendOnly"]
    assert (await call(wallet, 2, "me"))[0]["invites"] == [{"code": code, "name": "Player 1", "buyIn": 5}]
    assert await call(wallet, 2, "state", code) == ({"snapshot": None, "joinable": True, "buyIn": 5}, 200)
    await db.execute("INSERT INTO mini_friend_blocks VALUES(2,1,'block','now')")
    assert not (await call(wallet, 2, "me"))[0]["invites"]
    assert (await call(wallet, 2, "join", code))[1] == 404
    await db.execute("DELETE FROM mini_friend_blocks WHERE blocker_id=2 AND blocked_id=1")
    await db.execute("UPDATE mini_friendships SET token='new' WHERE low_id=1 AND high_id=2")
    assert (await call(wallet, 2, "join", code))[1] == 404
    await db.execute("UPDATE mini_friendships SET token='friend' WHERE low_id=1 AND high_id=2")
    assert (await call(wallet, 2, "join", code))[1] == 200
    assert await balance(wallet, 2) == 95
    assert (await call(wallet, 1, "leave", code))[1] == 200
    assert (await call(wallet, 2, "leave", code))[1] == 200
    assert not await db.get_bot_state(poker.FRIEND_LOBBY + code)
    assert await balance(wallet, 1) == await balance(wallet, 2) == 100
