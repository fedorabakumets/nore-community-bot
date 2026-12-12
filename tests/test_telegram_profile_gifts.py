from datetime import datetime, timezone
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock

import pytest

from community_bot import telegram_profile_gifts as gifts


def regular(**kwargs):
    return NS(type="regular", gift=NS(sticker=NS(file_id="regular-sticker", is_animated=True, emoji="🎁")),
              send_date=datetime.now(timezone.utc), **kwargs)


def test_normalize_public_regular_without_private_sender():
    result = gifts.normalize(regular(is_private=True, sender_user=NS(id=42), text="private"))
    assert result["source"] == "telegram"
    assert result["sender"] == ""
    assert result["item"]["animation"].startswith("/telegram-gift-art/")
    assert "private" not in str(result)


def test_omit_unavailable_gifts():
    assert gifts.normalize(regular(was_refunded=True)) is None
    assert gifts.normalize(regular(is_saved=False)) is None


@pytest.mark.asyncio
async def test_cached_reads_and_failure_do_not_break_local_collection():
    gifts._cache.clear()
    response = NS(gifts=[regular()], next_offset=None, total_count=1)
    bot = NS(id=123, get_user_gifts=AsyncMock(return_value=response))
    assert (await gifts.public_gifts(bot, 7))[1:] == (1, True)
    assert (await gifts.public_gifts(bot, 7))[1:] == (1, True)
    bot.get_user_gifts.assert_awaited_once()
    bot.get_user_gifts.side_effect = RuntimeError("unavailable")
    assert await gifts.public_gifts(bot, 8) == ([], 0, False)


@pytest.mark.asyncio
async def test_refresh_rechecks_cached_empty_telegram_profile():
    gifts._cache.clear()
    bot = NS(id=123, get_user_gifts=AsyncMock(side_effect=[
        NS(gifts=[], next_offset=None, total_count=0),
        NS(gifts=[regular()], next_offset=None, total_count=1),
    ]))
    assert await gifts.public_gifts(bot, 7) == ([], 0, True)
    assert (await gifts.public_gifts(bot, 7, refresh=True))[1:] == (1, True)
    assert (await gifts.public_gifts(bot, 7))[1:] == (1, True)
    assert (await gifts.public_gifts(bot, 7, refresh=True))[1:] == (1, True)
    assert bot.get_user_gifts.await_count == 2
