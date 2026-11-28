"""Closed game access checks without real bot or wallet writes."""
from unittest.mock import AsyncMock
from contextlib import asynccontextmanager

import pytest

from community_bot import beta_games, poker_api


@pytest.mark.parametrize("role,expected", [("owner", True), ("admin", True), ("moderator", False), ("user", False)])
async def test_beta_role(monkeypatch, role, expected):
    monkeypatch.setattr(beta_games, "effective_role", AsyncMock(return_value=role))
    assert await beta_games.allowed(None, None, 1) is expected
    req = {"actor": {"id": 1}}
    class Request(dict):
        app = {"db": None, "settings": None}
    response = await beta_games.dice_access(Request(req))
    assert response.status == (200 if expected else 403)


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
