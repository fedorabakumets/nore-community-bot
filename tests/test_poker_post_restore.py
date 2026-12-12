import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import EditMessageText
from aiogram.types import RichTextCustomEmoji

from community_bot import poker_post_button as post
from community_bot.database import Database


@pytest.mark.asyncio
@pytest.mark.parametrize("reject", [False, True])
async def test_restore(tmp_path, monkeypatch, reject):
    monkeypatch.setattr(post, "is_production", lambda: True)
    monkeypatch.setattr(post, "registration_open", lambda: True)
    monkeypatch.setattr(
        post,
        "post_emojis",
        AsyncMock(
            return_value=tuple(
                RichTextCustomEmoji(custom_emoji_id=str(i), alternative_text=e) for i, e in [(1, "🔴"), (2, "🍪")]
            )
        ),
    )
    db = Database(tmp_path / "test.sqlite")
    await db.initialize()
    await db.set_bot_state(post.STATE, "red")
    channel = SimpleNamespace(type="channel", linked_chat_id=-1002, id=-1001)
    bot = SimpleNamespace(
        get_chat=AsyncMock(return_value=channel), edit_message_reply_markup=AsyncMock(), edit_message_text=AsyncMock()
    )
    if reject:
        bot.edit_message_text.side_effect = TelegramBadRequest(
            EditMessageText(chat_id=-1001), "message can't be edited"
        )
    else:
        bot.edit_message_text.return_value = SimpleNamespace(message_id=37, chat=channel, rich_message=object())
    settings = SimpleNamespace(community_chat_id=-1002)
    await db.set_bot_state(post.POST_KEY, "-1004:36")
    await post.run(db, settings, bot)
    bot.edit_message_text.assert_not_called()
    await db.set_bot_state(post.POST_KEY, "-1001:36")
    await post.run(db, settings, bot)
    await post.run(db, settings, bot)
    bot.edit_message_text.assert_awaited_once()
    bot.edit_message_reply_markup.assert_not_called()
    assert await db.get_bot_state(post.RESTORE) == ("attempted" if reject else "confirmed")
    req = bot.edit_message_text.await_args.kwargs
    assert req["message_id"] == 37 and req["chat_id"] == -1001
    assert req["reply_markup"].inline_keyboard[0][0].style == "danger"
    methods = EditMessageText(**req)
    async with Bot("123456789:dummy") as local_bot:
        files = {}
        content = json.loads(local_bot.session.prepare_value(methods.rich_message, bot=local_bot, files=files))
        assert files and next(iter(files.values())).path.name == "poker-dec26.jpg"
    assert [b["type"] for b in content["blocks"]] == ["heading", "paragraph", "photo", "buttons", "details"]
    assert content["blocks"][3]["buttons"][0]["url"] == post.REGISTRATION
    assert json.dumps(content).count("custom_emoji_id") >= 2
