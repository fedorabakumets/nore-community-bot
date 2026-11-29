from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiogram import Bot
from aiogram.enums import ChatMemberStatus
from aiogram.methods import SendRichMessage

from community_bot import updates_feed
from community_bot.community_scope import CommunityScopeMiddleware


class FakeDB:
    def __init__(self):
        self.state = {}

    async def get_bot_state(self, key):
        return self.state.get(key)

    async def set_bot_state(self, key, value):
        self.state[key] = value

    async def execute(self, query, params):
        self.state.pop(params[0], None)


def group(username="noranoranoranoranora", chat_id=-100123):
    return SimpleNamespace(type="supergroup", username=username, id=chat_id)


async def test_publish_once_and_edit(monkeypatch):
    monkeypatch.setattr(updates_feed, "POSTS", (updates_feed.POSTS[0],))
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    db = FakeDB()
    bot = AsyncMock()
    bot.get_chat.return_value = group()
    bot.send_rich_message.return_value = SimpleNamespace(message_id=42)
    settings = SimpleNamespace(community_chat_id=-100999)
    await updates_feed.run(db, settings, bot)
    await updates_feed.run(db, settings, bot)
    assert bot.send_rich_message.await_count == 1
    assert bot.send_rich_message.call_args.args == (-100123,)
    assert bot.pin_chat_message.await_count == 1
    changed = dict(updates_feed.POSTS[0], revision="2")
    monkeypatch.setattr(updates_feed, "POSTS", (changed,))
    await updates_feed.run(db, settings, bot)
    bot.edit_message_text.assert_awaited_once()
    assert bot.edit_message_text.call_args.kwargs["message_id"] == 42
    assert bot.send_rich_message.await_count == 1


async def test_no_publish_to_primary_or_wrong_chat(monkeypatch):
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    bot = AsyncMock()
    db = FakeDB()
    bot.get_chat.return_value = group(chat_id=-100999)
    await updates_feed.run(db, SimpleNamespace(community_chat_id=-100999), bot)
    bot.get_chat.return_value = group(username="different")
    await updates_feed.run(db, SimpleNamespace(community_chat_id=-100999), bot)
    bot.send_rich_message.assert_not_awaited()


async def test_feed_ignored_without_leaving_other_groups(monkeypatch):
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    monkeypatch.setattr(updates_feed, "run", AsyncMock())
    handler = AsyncMock()
    bot = AsyncMock()
    db = FakeDB()
    data = {"event_chat": group(), "settings": SimpleNamespace(community_chat_id=-100999),
            "bot": bot, "db": db}
    event = SimpleNamespace(my_chat_member=SimpleNamespace(
        new_chat_member=SimpleNamespace(status=ChatMemberStatus.ADMINISTRATOR),
    ))
    middleware = CommunityScopeMiddleware()
    await middleware(handler, event, data)
    updates_feed.run.assert_awaited_once()
    handler.assert_not_awaited()
    bot.leave_chat.assert_not_awaited()
    data["event_chat"] = group(username="unrelated")
    await middleware(handler, event, data)
    bot.leave_chat.assert_awaited_once()


async def test_uncertain_delivery_does_not_duplicate(monkeypatch):
    monkeypatch.setattr(updates_feed, "POSTS", (updates_feed.POSTS[0],))
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    db = FakeDB()
    bot = AsyncMock()
    bot.get_chat.return_value = group()
    bot.send_rich_message.side_effect = TimeoutError()
    settings = SimpleNamespace(community_chat_id=-100999)
    await updates_feed.run(db, settings, bot)
    await updates_feed.run(db, settings, bot)
    assert bot.send_rich_message.await_count == 1


async def test_channel_publish_and_membership(monkeypatch):
    monkeypatch.setattr(updates_feed, "POSTS", (updates_feed.POSTS[0],))
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    chat = group()
    chat.type = "channel"
    bot = AsyncMock()
    bot.get_chat.return_value = chat
    bot.send_rich_message.return_value = SimpleNamespace(message_id=42)
    db = FakeDB()
    settings = SimpleNamespace(community_chat_id=-100999)
    event = SimpleNamespace(my_chat_member=SimpleNamespace(
        new_chat_member=SimpleNamespace(status=ChatMemberStatus.ADMINISTRATOR),
    ))
    handler = AsyncMock()
    await CommunityScopeMiddleware()(handler, event, {
        "event_chat": chat, "settings": settings, "db": db, "bot": bot,
    })
    bot.send_rich_message.assert_awaited_once()
    handler.assert_not_awaited()
    bot.leave_chat.assert_not_awaited()


async def test_music_announcement_upload_and_buttons_in_both_destinations(monkeypatch):
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    community = group(username=None, chat_id=-100999)
    channel = group()
    channel.type = "channel"
    bot = AsyncMock()
    bot.get_chat.side_effect = lambda destination: community if destination == community.id else channel
    bot.send_rich_message.side_effect = [SimpleNamespace(message_id=42), SimpleNamespace(message_id=43)]
    db = FakeDB()
    settings = SimpleNamespace(community_chat_id=community.id)

    await updates_feed.publish_music_announcement(db, settings, bot)
    await updates_feed.publish_music_announcement(db, settings, bot)

    calls = bot.send_rich_message.await_args_list
    assert [call.args[0] for call in calls] == [community.id, channel.id]
    bot.pin_chat_message.assert_not_awaited()
    button = calls[0].kwargs["reply_markup"].inline_keyboard[0][0]
    assert (button.text, button.url) == ("НОРА - МУЗЫКА", "https://t.me/nora_community_bot?startapp=nora_to_music")
    assert "reply_markup" not in calls[1].kwargs
    expected_links = ["https://t.me/noranoranoranoranora", "https://t.me/c/999/42"]
    serializer_bot = Bot("123456:fake-token-for-local-form")
    for call, link in zip(calls, expected_links, strict=True):
        rich = call.kwargs["rich_message"]
        assert rich.blocks[0].size == 1
        assert rich.blocks[3].photo.media.filename == "chat-row.jpg"
        assert [len(block.blocks) for block in rich.blocks if block.type == "collage"] == [2, 2, 2]
        assert rich.blocks[-2].buttons[0].url == "https://t.me/nora_community_bot?startapp"
        assert rich.blocks[-1].buttons[0].url == link
        method = SendRichMessage(chat_id=call.args[0], rich_message=rich)
        form = serializer_bot.session.build_form_data(serializer_bot, method)
        assert len(form()) == 9  # chat_id, rich_message and seven JPEG files


async def test_music_announcement_publishes_to_group_when_channel_is_unavailable(monkeypatch):
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    community = group(username=None, chat_id=-100999)
    bot = AsyncMock()
    bot.get_chat.side_effect = [TimeoutError(), community]
    bot.send_rich_message.return_value = SimpleNamespace(message_id=42)

    await updates_feed.publish_music_announcement(FakeDB(), SimpleNamespace(community_chat_id=community.id), bot)

    bot.send_rich_message.assert_awaited_once()
    assert bot.send_rich_message.await_args.args == (community.id,)


async def test_music_announcement_adds_button_to_existing_group_post(monkeypatch):
    monkeypatch.setattr(updates_feed, "is_production", lambda: True)
    monkeypatch.setenv("UPDATES_CHAT_ID", "@noranoranoranoranora")
    community = group(username=None, chat_id=-100999)
    channel = group()
    channel.type = "channel"
    bot = AsyncMock()
    bot.get_chat.side_effect = lambda destination: community if destination == community.id else channel
    db = FakeDB()
    for chat, message_id in [(community, 42), (channel, 43)]:
        key = f"updates_feed:{chat.id}:{updates_feed.MUSIC_POST['id']}"
        db.state[key] = str(message_id)
        db.state[key + ":revision"] = "1"

    settings = SimpleNamespace(community_chat_id=community.id)
    await updates_feed.publish_music_announcement(db, settings, bot)
    await updates_feed.publish_music_announcement(db, settings, bot)

    bot.send_rich_message.assert_not_awaited()
    bot.edit_message_text.assert_not_awaited()
    bot.edit_message_reply_markup.assert_awaited_once()
    edit = bot.edit_message_reply_markup.await_args.kwargs
    assert (edit["chat_id"], edit["message_id"]) == (community.id, 42)
    assert edit["reply_markup"].inline_keyboard[0][0].text == "НОРА - МУЗЫКА"
