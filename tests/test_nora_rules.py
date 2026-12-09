from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendRichMessage
from aiogram.types import Chat, Message, User

from community_bot.routers.nora import _rules_html_chapters, build_rules_rich, open_rules_card


def test_rules_rich_structure():
    rich = build_rules_rich("https://t.me/nora_community_bot")
    blocks = rich.model_dump(exclude_none=True)["blocks"]
    assert blocks[0]["type"] == "heading"
    assert blocks[0]["size"] == 1
    assert blocks[0]["text"] == "СВОД ПРАВИЛ НОРЫ"
    assert len([block for block in blocks if block["type"] == "heading"]) == 6
    sections = [block for block in blocks if block["type"] == "details"]
    assert len(sections) == 16
    first = sections[0]["blocks"]
    assert first[1]["text"][0]["text"] == "1.1.1."
    assert any("Участник Норы" in str(block) for block in blocks if block["type"] == "paragraph")
    assert any("☛ Санкция" in str(block) for block in sections[2]["blocks"])
    assert blocks[-1]["type"] == "buttons"


def test_rules_plain_fallback_keeps_all_clauses():
    chunks = list(_rules_html_chapters())
    assert all(len(chunk) <= 3500 for chunk in chunks)
    text = "\n".join(chunks)
    assert "<b>1.1.1.</b>" in text
    assert "<i>☛ Санкция" in text
    assert "<b>5.3.2.</b>" in text


@pytest.mark.parametrize("reject_rich", [False, True])
async def test_rules_button_responds_only_to_the_reader_in_the_same_topic(
    monkeypatch: pytest.MonkeyPatch, reject_rich: bool,
) -> None:
    chat = Chat(id=-100123, type="supergroup")
    author = User(id=9, first_name="Нора", is_bot=True)
    reader = User(id=7, first_name="Новичок", is_bot=False)
    bot = AsyncMock()
    message = Message(
        chat=chat, message_id=1, date=datetime.now(UTC), from_user=author,
        message_thread_id=12, is_topic_message=True,
    ).as_(bot)
    callback = SimpleNamespace(message=message, from_user=reader, id="rules-tap", answer=AsyncMock())
    fallback = AsyncMock()
    monkeypatch.setattr("community_bot.routers.nora.personal_reply", fallback)

    if reject_rich:
        async def send(chat_id, *, rich_message, **kwargs):
            raise TelegramBadRequest(
                method=SendRichMessage(chat_id=chat_id, rich_message=rich_message),
                message="Bad Request: rich format unavailable",
            )
        bot.send_rich_message.side_effect = send

    await open_rules_card(callback, SimpleNamespace(community_chat_id=chat.id))

    callback.answer.assert_awaited_once()
    bot.send_rich_message.assert_awaited_once()
    args, kwargs = bot.send_rich_message.await_args
    assert args == (chat.id,)
    assert kwargs["message_thread_id"] == 12
    assert kwargs["rich_message"].blocks[0].text == "СВОД ПРАВИЛ НОРЫ"
    assert kwargs["ephemeral_message_parameters"].receiver_user_id == reader.id
    assert kwargs["ephemeral_message_parameters"].callback_query_id == callback.id
    if reject_rich:
        assert [call.args[1] for call in fallback.await_args_list] == list(_rules_html_chapters())
        assert all(call.kwargs["actor"] == reader and call.kwargs["callback_id"] == callback.id
                   for call in fallback.await_args_list)
    else:
        fallback.assert_not_awaited()

    bot.reset_mock()
    await open_rules_card(callback, SimpleNamespace(community_chat_id=-100456))
    bot.send_rich_message.assert_not_awaited()
