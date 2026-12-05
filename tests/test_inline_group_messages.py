from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest
from aiogram.types import Chat, Message, User

from community_bot.aliases import is_group_command_to_sweep, message_trigger
from community_bot.ephemeral import GroupHousekeepingMiddleware


def group_message(text, via_bot=None):
    return Message(
        message_id=1, date=datetime.now(UTC),
        chat=Chat(id=-100123, type="supergroup"),
        from_user=User(id=123, is_bot=False, first_name="User"),
        text=text, via_bot=via_bot,
    )


@pytest.mark.asyncio
async def test_inline_content_is_not_deleted_or_executed_as_command():
    via_bot = User(id=456, is_bot=True, first_name="Nora")
    event = group_message("Нора · Магазин", via_bot)
    bot = AsyncMock()
    handler = AsyncMock()
    assert not is_group_command_to_sweep(event)
    assert message_trigger(event) is None
    await GroupHousekeepingMiddleware()(handler, event, {"bot": bot})
    bot.delete_message.assert_not_awaited()
    handler.assert_not_awaited()


def test_regular_group_command_is_still_recognized():
    event = group_message("Нора магазин")
    assert is_group_command_to_sweep(event)
    assert message_trigger(event) == ("shop", "")
