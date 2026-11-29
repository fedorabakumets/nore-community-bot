import logging
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from community_bot import birthday
from community_bot.routers import private


@pytest.mark.parametrize(('payload', 'is_bot', 'opens_ticket', 'source'), [
    ('idea', False, True, None),
    ('', False, False, None),
    ('src_tgapp', False, False, 'tgapp'),
    ('src_findmini', True, False, None),
    ('src_unknown', False, False, None),
    ('tgapp', False, False, None),
])
async def test_start_logs_known_sources(monkeypatch, caplog, payload, is_bot, opens_ticket, source):
    message = SimpleNamespace(
        from_user=SimpleNamespace(id=7, username='example_user', is_bot=is_bot),
        chat=SimpleNamespace(type='private'), text='/start '+payload, bot=object(),
    )
    state, db, settings = AsyncMock(), object(), SimpleNamespace(timezone="Europe/Moscow")
    monkeypatch.setattr(birthday, "offer_special_on_contact", AsyncMock())
    monkeypatch.setattr(birthday, "pending_gift", AsyncMock(return_value=None))
    register, ticket, welcome = AsyncMock(), AsyncMock(), AsyncMock()
    monkeypatch.setattr(private, 'register_telegram_user', register)
    monkeypatch.setattr(private, 'open_ticket', ticket)
    monkeypatch.setattr(private, '_send_welcome', welcome)
    with caplog.at_level(logging.INFO, logger=private.__name__):
        await private.start(message, state, db, settings)
    state.clear.assert_awaited_once()
    register.assert_awaited_once_with(db, message.from_user)
    if opens_ticket:
        ticket.assert_awaited_once_with(message, state, db, settings, message.bot)
        welcome.assert_not_awaited()
    else:
        ticket.assert_not_awaited()
        welcome.assert_awaited_once()
    acquisition = [record.message for record in caplog.records if record.name == private.__name__]
    assert acquisition == ([f'nora_acquisition_start source={source}'] if source else [])
