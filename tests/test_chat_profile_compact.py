from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendRichMessage
from aiogram.types import Chat, Message, RichMessage, User

from community_bot import friends_api, group_profile, recipient_errors
from community_bot.database import Database
from community_bot.domain import reputation_tier
from community_bot.group_friendship import group_friend_decision
from community_bot.group_profile import send_group_profile
from community_bot.profile_track import track_key
from community_bot.profile_visibility import STATE_PREFIX
from community_bot.routers import group, profile


@pytest.mark.parametrize("fallback", [False, True])
async def test_group_profile_card(tmp_path, fallback):
    db = Database(tmp_path / "test.db")
    await db.initialize()
    await db.ensure_user(2, telegram_name="Анна <3")
    await db.update_profile(2, "profile_bio", "Люблю <музыку>")
    await db.update_profile(2, "hobbies", "Кино и книги")
    await db.update_profile(2, "avatar_file_id", "telegram-photo")
    user = await db.get_user(2)
    chat = Chat(id=-100123, type="supergroup", is_forum=True)
    message = Message(message_id=1, date=1725000000, chat=chat, message_thread_id=5, is_topic_message=True)
    sent = message.model_copy(update={"message_id": 10})
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")),
        send_rich_message=AsyncMock(return_value=sent),
        send_message=AsyncMock(return_value=sent),
    )
    if fallback:
        bot.send_rich_message.side_effect = TelegramBadRequest(
            SendRichMessage(chat_id=chat.id, rich_message={"blocks": []}), "Rich message rejected",
        )
    await send_group_profile(message.as_(bot), db, SimpleNamespace(restricted_reputation_threshold=15), user, 1)

    send = bot.send_rich_message.await_args.kwargs
    assert send["message_thread_id"] == 5
    blocks = bot.send_rich_message.await_args_list[0].kwargs["rich_message"].blocks
    photo, votes, name, details, about, table, limits, actions = blocks
    assert photo.type == "photo" and photo.photo.media == "telegram-photo"
    assert name.type == "heading" and name.text == "Анна <3"
    like = next(part.button for part in details.text if getattr(part, "type", None) == "button")
    assert like.text == "❤️ 0" and like.style == "link"
    assert like.callback_data == "gprofile:like:2"
    assert [(button.text, button.style) for button in actions.buttons] == [
        ("❌", "danger"), ("📱", "primary"), ("👤", "success"),
    ]
    assert actions.buttons[0].callback_data == "ui:close"
    assert actions.buttons[1].url == "https://t.me/nora_bot?startapp=nora_profile_2"
    assert actions.buttons[2].callback_data == "gprofile:friend:2"
    assert table.is_compact and table.is_striped
    assert [cell.text for cell in table.cells[0]] == ["🍪 Печеньки", "Репутация"]
    tier = reputation_tier(user["reputation"], 15)
    assert [cell.text.text for cell in table.cells[1]] == [
        str(user["cookies"]), f'{user["reputation"]}/100 · {tier.label}',
    ]
    assert limits.type == "details" and limits.summary == "Лимиты" and not limits.is_open
    limit_table, limit_action = limits.blocks
    assert limit_table.is_compact
    assert [[cell.text for cell in row] for row in limit_table.cells] == [
        ["🐩 5/5", "📹 5/5"],
        ["🎧 5/5", "⚖️ 1/1"],
    ]
    assert [(button.text, button.callback_data) for button in limit_action.buttons] == [
        ("♻️ Восстановить", "gprofile:limits:restore:2"),
        ("🎁 Подарить", "gprofile:limits:gift:2"),
    ]
    assert about.summary == "О себе"
    assert not about.is_open
    assert about.blocks[0].text == "Люблю <музыку>"
    assert [button.callback_data for button in votes.buttons] == [
        "profile_action:rep_up:2", "profile_action:rep_down:2",
    ]
    assert await db.get_ui_owner(chat.id, sent.message_id) == 1
    if fallback:
        args, kwargs = bot.send_message.await_args
        assert "Анна &lt;3" in args[1] and "Люблю &lt;музыку&gt;" in args[1]
        assert kwargs["message_thread_id"] == 5
        assert kwargs["reply_markup"].inline_keyboard[0][0].callback_data == "gprofile:like:2"
        assert kwargs["reply_markup"].inline_keyboard[1][1].callback_data == "profile_action:rep_down:2"
        assert "Лимиты" in args[1] and "🐩" in args[1]
        assert [button.callback_data for button in kwargs["reply_markup"].inline_keyboard[2]] == [
            "gprofile:limits:restore:2", "gprofile:limits:gift:2",
        ]
    else:
        bot.send_message.assert_not_awaited()



async def test_group_profile_keeps_rich_when_telegram_rejects_nested_buttons(tmp_path):
    db = Database(tmp_path / "fallback-rich.db")
    await db.initialize()
    await db.ensure_user(2, telegram_name="Анна")
    user = await db.get_user(2)
    message = Message(message_id=1, date=1725000000, chat=Chat(id=-100123, type="supergroup"))
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")),
        send_rich_message=AsyncMock(),
        send_message=AsyncMock(),
    )
    sent = message.model_copy(update={"message_id": 21})

    async def accept_only_external_buttons(*args, **kwargs):
        rich = kwargs["rich_message"]
        has_nested_buttons = any(
            block.type == "details" and block.summary == "Лимиты"
            and any(part.type == "buttons" for part in block.blocks)
            for block in rich.blocks
        )
        if has_nested_buttons:
            raise TelegramBadRequest(
                SendRichMessage(chat_id=-100123, rich_message={"blocks": []}), "Nested buttons not supported",
            )
        return sent

    bot.send_rich_message.side_effect = accept_only_external_buttons
    await send_group_profile(message.as_(bot), db, SimpleNamespace(restricted_reputation_threshold=0), user, 2)
    assert bot.send_rich_message.await_count >= 2
    bot.send_message.assert_not_awaited()
    blocks = bot.send_rich_message.await_args.kwargs["rich_message"].blocks
    detail = next(block for block in blocks if block.type == "details" and block.summary == "Лимиты")
    assert detail.blocks[0].type == "paragraph"
    assert any(block.type == "buttons" and [
        button.callback_data for button in block.buttons
    ] == ["gprofile:limits:restore:2", "gprofile:limits:gift:2"] for block in blocks)



async def test_private_profile_routes_to_safe_group_card(monkeypatch):
    message = SimpleNamespace(
        chat=SimpleNamespace(type="group"), from_user=SimpleNamespace(id=1),
        reply_to_message=None, answer=AsyncMock(),
    )
    monkeypatch.setattr(profile, "register_telegram_user", AsyncMock(return_value={"user_id": 1, "profile_private": 1}))
    send = AsyncMock()
    monkeypatch.setattr(profile, "send_group_profile", send)
    await profile.show_profile(message, object(), object())
    message.answer.assert_not_awaited()
    send.assert_awaited_once()


@pytest.mark.parametrize("decline", [False, True])
async def test_group_friendship_request_and_removal(tmp_path, monkeypatch, decline):
    db = Database(tmp_path / "friends.db")
    await db.initialize()
    await db.ensure_user(1, telegram_name="Пётр")
    await db.ensure_user(2, username="anna", telegram_name="Анна")
    await db.ensure_user(3, telegram_name="Третий участник")
    settings = SimpleNamespace(is_owner=lambda _: False, restricted_reputation_threshold=15)
    message = Message(message_id=8, date=1725000000, chat=Chat(id=-100123, type="supergroup"),
                      message_thread_id=123, is_topic_message=True)
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")),
        send_rich_message=AsyncMock(return_value=message),
    )
    await send_group_profile(message.as_(bot), db, settings, await db.get_user(2), 1)
    rich = bot.send_rich_message.await_args.kwargs["rich_message"]
    received = RichMessage.model_validate(rich.model_dump(exclude_none=True))
    message = message.model_copy(update={"rich_message": received})
    edit = AsyncMock()
    monkeypatch.setattr(Message, "edit_text", edit)
    delete = AsyncMock()
    monkeypatch.setattr(Message, "delete", delete)
    deliver = AsyncMock()
    monkeypatch.setattr(friends_api, "deliver_friend_notice", deliver)
    callback = SimpleNamespace(
        data="gprofile:friend:2", from_user=SimpleNamespace(id=1), message=message, answer=AsyncMock(),
    )
    await profile.group_profile_friend(callback, db, settings, bot)
    deliver.assert_awaited_once()
    assert await db.fetchone("SELECT requester_id FROM mini_friendships") == {"requester_id": 1}
    notice = await db.fetchone("SELECT user_id, text FROM notify_inbox")
    assert notice["user_id"] == 2 and "Пётр хочет добавить тебя в друзья" in notice["text"]
    sent = bot.send_rich_message.await_args.kwargs
    assert sent["message_thread_id"] == 123 and sent["reply_parameters"].message_id == message.message_id
    assert sent["ephemeral_message_parameters"].receiver_user_id == 2
    paragraph, actions, close = sent["rich_message"].blocks
    assert close.buttons[0].callback_data == "recipient-error:close:2"
    assert paragraph.text[0].user.id == 2 and paragraph.text[2].user.id == 1
    assert [button.text for button in actions.buttons] == ["Принять", "Отказаться"]
    invite_count = bot.send_rich_message.await_count
    await profile.group_profile_friend(callback, db, settings, bot)
    assert bot.send_rich_message.await_count == invite_count

    prompt = message.model_copy(update={"message_id": 9, "reply_to_message": message})
    decision = SimpleNamespace(
        data=actions.buttons[int(decline)].callback_data,
        from_user=SimpleNamespace(id=3), message=prompt, answer=AsyncMock(),
    )
    await group_friend_decision(decision, db, settings, bot)
    delete.assert_not_awaited()
    decision.from_user.id = 2
    await group_friend_decision(decision, db, settings, bot)
    delete.assert_awaited_once()
    if decline:
        assert await friends_api.current_relationship(db, 1, 2) is None
        edit.assert_not_awaited()
        return
    assert await friends_api.accepted(db, 1, 2)
    assert edit.await_args.kwargs["rich_message"].blocks[-1].buttons[2].text == "🫂"

    await profile.group_profile_friend(callback, db, settings, bot)
    removal = bot.send_rich_message.await_args.kwargs
    assert removal["ephemeral_message_parameters"].receiver_user_id == 1
    warning, choices, _ = removal["rich_message"].blocks
    assert warning.text[1].text == "@anna"
    assert [(btn.text, btn.style) for btn in choices.buttons] == [("ДА", "danger"), ("Нет", "link")]
    decision.message = prompt.model_copy(update={"message_id": 10})
    decision.data = choices.buttons[1].callback_data
    decision.from_user.id = 1
    await group_friend_decision(decision, db, settings, bot)
    assert await friends_api.accepted(db, 1, 2)
    assert delete.await_count == 2

    await profile.group_profile_friend(callback, db, settings, bot)
    choices = bot.send_rich_message.await_args.kwargs["rich_message"].blocks[-2]
    decision.message = prompt.model_copy(update={"message_id": 11})
    decision.data = choices.buttons[0].callback_data
    decision.from_user.id = 2
    await group_friend_decision(decision, db, settings, bot)
    assert await friends_api.accepted(db, 1, 2)
    assert delete.await_count == 2
    decision.from_user.id = 1
    await group_friend_decision(decision, db, settings, bot)
    assert not await friends_api.accepted(db, 1, 2)
    assert delete.await_count == 3
    edited = edit.await_args.kwargs["rich_message"]
    assert edited.blocks[-1].buttons[2].text == "👤"


@pytest.mark.parametrize(("direction", "value"), [("up", 65), ("down", 50)])
async def test_reputation_button_pings_target_only_on_success(tmp_path, monkeypatch, direction, value):
    db = Database(tmp_path / "reputation.db")
    await db.initialize()
    await db.ensure_user(1, telegram_name="Пётр")
    await db.ensure_user(2, telegram_name="Анна")
    await db.ensure_user(3, telegram_name="Другой участник")
    await db.execute("UPDATE users SET reputation=CASE WHEN user_id=1 THEN 80 ELSE 60 END")
    settings = SimpleNamespace(restricted_reputation_threshold=15, community_chat_id=-100123, timezone="UTC")
    chat = Chat(id=-100123, type="supergroup")
    message = Message(message_id=5, date=1725000000, chat=chat, message_thread_id=3, is_topic_message=True)
    callback = SimpleNamespace(
        id="first", data=f"profile_action:rep_{direction}:2",
        from_user=User(id=1, is_bot=False, first_name="Пётр"), message=message, answer=AsyncMock(),
    )
    post = AsyncMock()
    monkeypatch.setattr(Message, "answer", post)
    bot = SimpleNamespace(
        get_chat_member=AsyncMock(return_value=SimpleNamespace(status="member")),
        restrict_chat_member=AsyncMock(),
        send_rich_message=AsyncMock(),
    )
    await group.profile_action(callback, db, settings, bot)
    post.assert_awaited_once()
    ping = post.await_args.args[0]
    assert '<a href="tg://user?id=2">Анна</a>' in ping and f"теперь {value}" in ping
    assert post.await_args.kwargs["parse_mode"] == "HTML"
    assert (await db.get_user(2))["reputation"] == value

    day = datetime.now(UTC).date()
    for _ in range(2):
        await db.apply_reputation(1, 2, 0, day)
    callback.id = "over-limit"
    await group.profile_action(callback, db, settings, bot)
    post.assert_awaited_once()
    bot.send_rich_message.assert_awaited_once()
    error = bot.send_rich_message.await_args
    assert "Дневной лимит исчерпан" in error.kwargs["rich_message"].blocks[0].text
    assert error.kwargs["ephemeral_message_parameters"].receiver_user_id == 1
    assert error.kwargs["message_thread_id"] == 3
    assert error.kwargs["rich_message"].blocks[-1].buttons[0].text == "❌"
    assert error.kwargs["reply_markup"] is None
    callback.answer.assert_awaited_with()

    announce = AsyncMock()
    assert not await group._apply_chat_reputation(
        db, bot, settings, chat.id, callback.from_user, await db.get_user(3), 5, announce, thread_id=4,
    )
    announce.assert_not_awaited()
    bot.send_rich_message.assert_awaited_once()
    assert (await db.get_user(2))["reputation"] == value


@pytest.mark.parametrize("fallback", [False, True])
async def test_hidden_group_profile_only_delivers_data_to_owner(tmp_path, fallback):
    db = Database(tmp_path / "hidden.db")
    await db.initialize()
    await db.ensure_user(2, telegram_name="Участник")
    await db.execute("UPDATE users SET profile_private=1, profile_bio='SECRET', cookies=12345 WHERE user_id=2")
    await db.set_bot_state(track_key(2), '{"file_id": "private-song", "title": "Secret song", "artist": ""}')
    chat = Chat(id=-100123, type="supergroup")
    message = Message(message_id=1, date=1725000000, chat=chat)
    sent = message.model_copy(update={"message_id": 10})
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")),
        send_rich_message=AsyncMock(return_value=sent),
        send_message=AsyncMock(return_value=sent),
        send_audio=AsyncMock(return_value=sent),
    )
    if fallback:
        bot.send_rich_message.side_effect = TelegramBadRequest(
            SendRichMessage(chat_id=chat.id, rich_message={"blocks": []}), "Rich message rejected",
        )
    settings = SimpleNamespace(restricted_reputation_threshold=15)
    target = await db.get_user(2)
    await send_group_profile(message.as_(bot), db, settings, target, 1)
    bot.send_rich_message.assert_not_awaited()
    error = bot.send_message.await_args
    assert error.kwargs["ephemeral_message_parameters"].receiver_user_id == 1
    assert error.args[1] == "🔒 Этот профиль скрыт."

    await send_group_profile(message.as_(bot), db, settings, target, 2)
    for request in bot.send_rich_message.await_args_list:
        assert request.kwargs["ephemeral_message_parameters"].receiver_user_id == 2
    answer = bot.send_message.await_args if fallback else bot.send_rich_message.await_args
    assert answer.kwargs["ephemeral_message_parameters"].receiver_user_id == 2
    if fallback:
        assert "SECRET" in answer.args[1] and "12\u202f345" in answer.args[1]
        assert bot.send_audio.await_args.kwargs["ephemeral_message_parameters"].receiver_user_id == 2
    else:
        blocks = answer.kwargs["rich_message"].blocks
        about = next(block for block in blocks if block.type == "details")
        stats = next(block for block in blocks if block.type == "table")
        audio = next(block for block in blocks if block.type == "audio")
        assert about.blocks[0].text == "SECRET" and stats.cells[1][0].text.text == "12\u202f345"
        assert audio.audio.media == "private-song"
        bot.send_audio.assert_not_awaited()
    assert await db.get_ui_owner(chat.id, sent.message_id) is None


@pytest.mark.parametrize("fallback", [False, True])
async def test_partial_group_profile_shares_selected_fields_only_with_visitors(tmp_path, fallback):
    db = Database(tmp_path / "partial.db")
    await db.initialize()
    await db.ensure_user(2, telegram_name="Анна")
    await db.execute(
        "UPDATE users SET profile_private=1, profile_bio='PUBLIC BIO', city='SECRET CITY', "
        "tg_channel_url='https://t.me/secret_channel', avatar_file_id='SECRET AVATAR', cookies=12345 WHERE user_id=2",
    )
    await db.set_bot_state(f"{STATE_PREFIX}2", '{"bio": true, "reputation": true}')
    chat = Chat(id=-100123, type="supergroup")
    message = Message(message_id=1, date=1725000000, chat=chat)
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")),
        send_rich_message=AsyncMock(return_value=message),
        send_message=AsyncMock(return_value=message),
    )
    if fallback:
        bot.send_rich_message.side_effect = TelegramBadRequest(
            SendRichMessage(chat_id=chat.id, rich_message={"blocks": []}), "Rich message rejected",
        )
    target = await db.get_user(2)
    for requester in (1, 2):
        await send_group_profile(
            message.as_(bot), db, SimpleNamespace(restricted_reputation_threshold=15), target, requester,
        )
        request = bot.send_message.await_args if fallback else bot.send_rich_message.await_args
        ephemeral = request.kwargs.get("ephemeral_message_parameters")
        payload = str(request)
        assert "PUBLIC BIO" in payload and "Репутация" in payload
        if requester == 1:
            assert ephemeral is None
            assert not any(word in payload for word in ("SECRET", "secret_channel", "Печеньки", "Лимиты", "скрыт"))
        else:
            assert ephemeral.receiver_user_id == 2
            assert "SECRET CITY" in payload and "secret_channel" in payload
            assert "recipient-error:close:2" in payload


async def test_group_profile_cooldown_shared_across_targets_and_expires_ephemeral_errors(tmp_path, monkeypatch):
    db = Database(tmp_path / "cooldown.db")
    await db.initialize()
    await db.ensure_user(1, telegram_name="Автор")
    await db.ensure_user(2, telegram_name="Анна")
    self_profile, other_profile = await db.get_user(1), await db.get_user(2)
    settings = SimpleNamespace(restricted_reputation_threshold=15)
    chat = Chat(id=-100123, type="supergroup", is_forum=True)
    message = Message(message_id=1, date=1725000000, chat=chat, message_thread_id=5, is_topic_message=True)
    now = 100.0
    monkeypatch.setattr(group_profile, "monotonic", lambda: now)
    schedule = AsyncMock()
    monkeypatch.setattr(recipient_errors, "sleep", schedule)
    bot = SimpleNamespace(
        me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")),
        delete_ephemeral_message=AsyncMock(),
    )

    async def send_rich(chat_id, **kwargs):
        ephemeral = kwargs.get("ephemeral_message_parameters")
        if ephemeral:
            return message.model_copy(update={"message_id": 0, "ephemeral_message_id": int(now)})
        return message

    bot.send_rich_message = AsyncMock(side_effect=send_rich)
    event = message.as_(bot)
    await send_group_profile(event, db, settings, other_profile, 1)
    for elapsed in (0, 2, 9):
        now = 100 + elapsed
        await send_group_profile(event, db, settings, self_profile, 1)
        request = bot.send_rich_message.await_args.kwargs
        assert request["ephemeral_message_parameters"].receiver_user_id == 1
        assert request["message_thread_id"] == 5
        blocks = request["rich_message"].blocks
        assert f"через {15 - elapsed} секунд" in blocks[0].text
        assert blocks[-1].buttons[0].text == "❌"
    await send_group_profile(event, db, settings, self_profile, 2)
    assert bot.send_rich_message.await_args.kwargs.get("ephemeral_message_parameters") is None
    now = 115
    await send_group_profile(event, db, settings, self_profile, 1)
    assert bot.send_rich_message.await_args.kwargs["ephemeral_message_parameters"].receiver_user_id == 1
    assert "через" not in str(bot.send_rich_message.await_args.kwargs["rich_message"])
    assert [call.args for call in schedule.await_args_list] == [(15.0,)] * 3
    deleted = [call.kwargs["ephemeral_message_id"] for call in bot.delete_ephemeral_message.await_args_list]
    assert deleted == [100, 102, 109]
