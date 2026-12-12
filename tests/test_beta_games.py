"""Closed game access checks without real bot or wallet writes."""
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from community_bot import beta_games, poker_api
from community_bot.database import Database


async def test_dice_default_permissions(tmp_path):
    db = Database(tmp_path / "dice-access.db")
    await db.initialize()
    settings = SimpleNamespace(is_owner=lambda uid: uid == 1, moderator_ids=frozenset())

    class Request(dict):
        app = {"db": db, "settings": settings}

    for uid, role, status in (
        (1, "member", 200), (2, "admin", 200), (3, "moderator", 403),
        (4, "member", 403), (5, "tester", 403),
    ):
        await db.ensure_user(uid)
        await db.set_role(uid, role)
        response = await beta_games.dice_access(Request(actor={"id": uid}))
        assert response.status == status


@pytest.mark.parametrize("kind", ["state", "join", "link", "invite"])
async def test_poker_public_routes_reach_wallet(monkeypatch, kind):
    role_check = AsyncMock(return_value=False)
    monkeypatch.setattr(beta_games, "allowed", role_check)
    wallet = AsyncMock(return_value=({"error": "Стол закрыт"}, 404))
    monkeypatch.setattr(poker_api, "wallet_action", wallet)
    conn = AsyncMock()

    class DB:
        @asynccontextmanager
        async def connect(self):
            yield conn

    class Request(dict):
        app = {"db": DB(), "settings": None, poker_api.ENGINE_KEY: object()}
        match_info = {"kind": kind, "code": "ABCDEFGH"}
        path = "/api/poker/rooms/ABCDEFGH"
        method = "POST" if kind in {"join", "invite"} else "GET"

    response = await poker_api.action(Request(actor={"id": 1}))
    assert response.status == 404
    wallet.assert_awaited_once()
    role_check.assert_not_awaited()
