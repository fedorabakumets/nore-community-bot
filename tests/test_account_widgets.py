from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from community_bot.account_widgets import account_state, handle_account_query, widget_document

SETTINGS = SimpleNamespace(restricted_reputation_threshold=50)


def test_wallet_and_reputation_use_current_domain_rules():
    user = {"cookies": 1234, "reputation": 74, "cookie_debt": 5}
    assert account_state(user, SETTINGS, "wallet") == {
        "value": 1234, "tier": "Серебро", "commission": 20, "debt": 5,
    }
    state = account_state(user, SETTINGS, "reputation")
    assert state["remaining"] == 16 and state["discount"] == 5
    assert account_state({**user, "reputation": 90}, SETTINGS, "reputation")["remaining"] == 0
    for kind in ("wallet", "reputation"):
        assert "nora-account:" in widget_document(kind)


@pytest.mark.asyncio
async def test_account_queries_cannot_read_other_users_or_group_data():
    bot, db = AsyncMock(), AsyncMock()
    query = {"id": "test", "data": "nora-account:wallet", "type": {"type": "data"},
             "chat": {"id": 123, "type": "private"}, "from": {"id": 456}, "message_id": 1}
    assert await handle_account_query(bot, db, SETTINGS, query)
    db.get_user.assert_not_awaited()
    assert bot.await_args.args[0].data == '{"ok": false, "state": null}'


@pytest.mark.asyncio
async def test_inline_navigation_does_not_send_placeholder_messages(monkeypatch):
    from community_bot.routers.inline import handle_inline

    monkeypatch.setenv("MINIAPP_URL", "https://nora.example/")
    bot = SimpleNamespace(me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")))
    db = AsyncMock()
    for term in ("", "dot", "нора", "магазин", "кошелёк", "репутация"):
        query = SimpleNamespace(query=term, answer=AsyncMock())
        await handle_inline(query, bot, db, SETTINGS)
        options = query.answer.await_args.kwargs
        assert options["results"] == []
        assert options["button"] is not None
        if term in ("кошелёк", "репутация"):
            assert options["button"].start_parameter in ("widget_wallet", "widget_reputation")
