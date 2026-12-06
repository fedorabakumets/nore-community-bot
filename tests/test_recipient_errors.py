"""Recipient errors stay private and repeat only after the cooldown."""
import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram import Bot
from aiogram.client.session.base import BaseSession
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import SendMessage, SendRichMessage
from aiogram.types import Chat, EphemeralMessageParameters, Message, ReplyParameters, RichMessage, User

from community_bot import recipient_errors
from community_bot.ephemeral import EphemeralSendMiddleware
from community_bot.group_message_close import GroupCloseSendMiddleware
from community_bot.pet_video import PetVideoQueue
from community_bot.reply_rich import ReplyRichMiddleware
from community_bot.routers.nora import nora_video
from community_bot.staff_chat import StaffChatOutgoingMiddleware, capture

CHAT = -10012345


class Session(BaseSession):
    def __init__(self):
        super().__init__()
        self.sent = []

    async def close(self):
        pass

    async def make_request(self, bot, method, **kwargs):
        self.sent.append(method)
        assert isinstance(method, (SendMessage, SendRichMessage))
        return Message(
            message_id=100, ephemeral_message_id=25, text=getattr(method, "text", None),
            date=datetime.now(UTC), chat=Chat(id=CHAT, type="supergroup"),
            from_user=User(id=bot.id, first_name="Nora", is_bot=True),
        )

    async def stream_content(self, *args, **kwargs):
        raise AssertionError("Unexpected network")
        yield b""


def event(bot, mid, uid):
    return Message.model_validate({
        "message_id": mid, "date": datetime.now(UTC), "chat": {"id": CHAT, "type": "supergroup"},
        "from": {"id": uid, "first_name": "Guest", "is_bot": False},
        "text": "Нора https://example.com/not-a-video",
    }, context={"bot": bot})


async def test_repeated_video_hint_is_one_recipient_only_send_without_archive(monkeypatch):
    now = [30.0]
    monkeypatch.setattr(recipient_errors, "monotonic", lambda: now[0])
    session = Session()
    bot = Bot("987:fake-token", session=session)
    bot.community_settings = SimpleNamespace(community_chat_id=CHAT)
    db = bot.community_db = SimpleNamespace(remember_bot_message=AsyncMock(), execute=AsyncMock())
    for middleware in (
        EphemeralSendMiddleware(), ReplyRichMiddleware(), GroupCloseSendMiddleware(), StaffChatOutgoingMiddleware(),
    ):
        session.middleware.register(middleware)
    queue = PetVideoQueue(db)
    for mid, uid in ((1, 21), (2, 21), (3, 22)):
        await nora_video(event(bot, mid, uid), bot.community_settings, queue)
    assert [m.ephemeral_message_parameters.receiver_user_id for m in session.sent] == [21, 22]
    assert all("Пришли ссылку на TikTok" in m.text for m in session.sent)
    now[0] += recipient_errors.REPEAT_WINDOW + 1
    await nora_video(event(bot, 4, 21), bot.community_settings, queue)
    assert [m.ephemeral_message_parameters.receiver_user_id for m in session.sent] == [21, 22, 21]
    db.remember_bot_message.assert_not_awaited()
    db.execute.assert_not_awaited()


async def test_concurrent_repeats_and_other_errors_or_topics():
    started = asyncio.Event()
    release = asyncio.Event()

    async def deliver(*args, **kwargs):
        started.set()
        await release.wait()

    bot = SimpleNamespace(send_message=AsyncMock(side_effect=deliver))
    first = asyncio.create_task(recipient_errors.send_error(bot, CHAT, 21, "Ошибка", message_thread_id=11))
    await started.wait()
    await recipient_errors.send_error(bot, CHAT, 21, "Ошибка", message_thread_id=11)
    assert bot.send_message.await_count == 1
    release.set()
    await first
    await recipient_errors.send_error(bot, CHAT, 21, "Ошибка", message_thread_id=12)
    await recipient_errors.send_error(bot, CHAT, 21, "Другая ошибка", message_thread_id=11)
    await recipient_errors.send_error(bot, CHAT, 21, "Ошибка", message_thread_id=11)
    assert bot.send_message.await_count == 3


async def test_ambiguous_network_failure_is_not_retried_or_sent_publicly():
    method = SendMessage(chat_id=CHAT, text="Ошибка")
    bot = SimpleNamespace(send_message=AsyncMock(side_effect=[
        TelegramBadRequest(method, "definitive rejection"),
        TelegramNetworkError(method, "response timeout"),
    ]))
    for _ in range(3):
        await recipient_errors.send_error(bot, CHAT, 21, "Ошибка")
    assert bot.send_message.await_count == 2
    assert all(
        call.kwargs["ephemeral_message_parameters"].receiver_user_id == 21
        for call in bot.send_message.await_args_list
    )


async def test_native_ephemeral_bypasses_rich_conversion_and_staff_capture():
    session = Session()
    bot = Bot("987:fake-token", session=session)
    db = bot.community_db = SimpleNamespace(remember_bot_message=AsyncMock(), execute=AsyncMock())
    bot.community_settings = SimpleNamespace(community_chat_id=CHAT)
    for middleware in (
        EphemeralSendMiddleware(), ReplyRichMiddleware(), GroupCloseSendMiddleware(), StaffChatOutgoingMiddleware(),
    ):
        session.middleware.register(middleware)
    method = SendMessage(
        chat_id=CHAT, text="Сообщение", reply_parameters=ReplyParameters(message_id=5),
        ephemeral_message_parameters=EphemeralMessageParameters(receiver_user_id=21),
    )
    result = await bot(method)
    assert session.sent == [method]
    await capture(db, bot.community_settings, result)
    db.execute.assert_not_awaited()
    db.remember_bot_message.assert_not_awaited()


async def test_pet_care_notice_can_only_be_closed_by_its_recipient():
    from community_bot.pet_care import PET_CARE_ERROR

    session = Session()
    bot = Bot("987:fake-token", session=session)
    await recipient_errors.message_error(event(bot, 1, 21), PET_CARE_ERROR)
    method = session.sent[0]
    assert isinstance(method, SendRichMessage)
    assert method.reply_markup is None
    assert method.rich_message.blocks[0].text == PET_CARE_ERROR
    button = method.rich_message.blocks[-1].buttons[0]
    assert button.text == "❌"
    assert method.ephemeral_message_parameters.receiver_user_id == 21

    message = Message(
        message_id=0, ephemeral_message_id=25,
        date=datetime.now(UTC), chat=Chat(id=CHAT, type="supergroup"),
        receiver_user=User(id=21, first_name="Guest", is_bot=False),
        rich_message=RichMessage.model_validate(method.rich_message.model_dump(exclude_none=True)),
    )
    deleter = SimpleNamespace(delete_ephemeral_message=AsyncMock(), delete_message=AsyncMock())
    callback = SimpleNamespace(
        message=message, from_user=SimpleNamespace(id=22), data=button.callback_data,
        answer=AsyncMock(), bot=deleter,
    )
    await recipient_errors.dismiss_error(callback)
    deleter.delete_ephemeral_message.assert_not_awaited()

    callback.from_user.id = 21
    await recipient_errors.dismiss_error(callback)
    deleter.delete_ephemeral_message.assert_awaited_once_with(
        chat_id=CHAT, receiver_user_id=21, ephemeral_message_id=25,
    )
    deleter.delete_message.assert_not_awaited()


async def test_group_errors_expire_after_15_seconds_using_native_deletion(monkeypatch):
    started = asyncio.Event()
    release = asyncio.Event()
    delays = []

    async def sleep(seconds):
        delays.append(seconds)
        started.set()
        await release.wait()

    monkeypatch.setattr(recipient_errors, "sleep", sleep)
    message = Message(
        message_id=0, ephemeral_message_id=41, chat=Chat(id=CHAT, type="supergroup"),
        date=datetime.now(UTC),
    )
    bot = SimpleNamespace(
        send_message=AsyncMock(return_value=message),
        delete_ephemeral_message=AsyncMock(), delete_message=AsyncMock(),
    )
    await recipient_errors.send_error(bot, CHAT, 21, "Ошибка")
    await started.wait()
    assert delays == [15]
    bot.delete_ephemeral_message.assert_not_awaited()
    task = recipient_errors._expirations[(id(bot), CHAT, 21, 41)]
    release.set()
    await task
    bot.delete_ephemeral_message.assert_awaited_once_with(
        chat_id=CHAT, receiver_user_id=21, ephemeral_message_id=41,
    )
    bot.delete_message.assert_not_awaited()


async def test_manual_dismiss_cancels_the_scheduled_deletion():
    button = recipient_errors.dismiss_button(21)
    message = Message.model_validate({
        "message_id": 0, "ephemeral_message_id": 41, "date": 1000,
        "chat": {"id": CHAT, "type": "supergroup"},
        "receiver_user": {"id": 21, "first_name": "Guest", "is_bot": False},
        "reply_markup": {"inline_keyboard": [[button.model_dump(exclude_none=True)]]},
    })
    bot = SimpleNamespace(delete_ephemeral_message=AsyncMock())
    callback = SimpleNamespace(
        message=message, from_user=SimpleNamespace(id=21), data=button.callback_data,
        answer=AsyncMock(), bot=bot,
    )
    recipient_errors.expire_error(bot, message, 21)
    task = recipient_errors._expirations[(id(bot), CHAT, 21, 41)]
    await recipient_errors.dismiss_error(callback)
    await asyncio.gather(task, return_exceptions=True)
    assert task.cancelled()
    bot.delete_ephemeral_message.assert_awaited_once_with(
        chat_id=CHAT, receiver_user_id=21, ephemeral_message_id=41,
    )


async def test_reputation_warnings_share_one_window_per_voter_across_chats(monkeypatch):
    now = [30.0]
    monkeypatch.setattr(recipient_errors, "monotonic", lambda: now[0])
    bot = SimpleNamespace(send_message=AsyncMock(), send_rich_message=AsyncMock())
    await recipient_errors.send_reputation_error(bot, CHAT, 21, "Максимум", message_thread_id=1)
    await recipient_errors.send_reputation_error(bot, CHAT, 21, "Минимум", message_thread_id=2)
    await recipient_errors.send_reputation_error(bot, CHAT - 1, 21, "Дневной лимит")
    await recipient_errors.send_reputation_error(bot, CHAT, 22, "Максимум")
    await recipient_errors.send_error(bot, CHAT, 21, "Другая ошибка")
    now[0] += 1799
    await recipient_errors.send_reputation_error(bot, CHAT, 21, "Дневной лимит")
    bot.send_message.assert_awaited_once()
    assert bot.send_message.await_args.args[1] == "Другая ошибка"
    assert [call.kwargs["rich_message"].blocks[0].text for call in bot.send_rich_message.await_args_list] == [
        "Максимум", "Максимум",
    ]
    now[0] += 1
    await recipient_errors.send_reputation_error(bot, CHAT, 21, "Дневной лимит")
    assert bot.send_rich_message.await_args.kwargs["rich_message"].blocks[0].text == "Дневной лимит"
    assert bot.send_rich_message.await_count == 3


@pytest.mark.parametrize("reputation", [True, False])
async def test_rich_rejection_keeps_the_warning_ephemeral_without_a_separate_close_button(reputation, monkeypatch):
    from community_bot.pet_care import PET_CARE_ERROR

    sent = Message(message_id=0, ephemeral_message_id=41, chat=Chat(id=CHAT, type="supergroup"), date=1000)
    bot = SimpleNamespace(
        send_rich_message=AsyncMock(side_effect=TelegramBadRequest(
            SendMessage(chat_id=CHAT, text="Ошибка"), "Rich messages unsupported",
        )),
        send_message=AsyncMock(return_value=sent),
    )
    expired = []
    monkeypatch.setattr(recipient_errors, "expire_error", lambda *args: expired.append(args))
    text = "Дневной лимит" if reputation else PET_CARE_ERROR
    result = await recipient_errors.send_error(bot, CHAT, 21, text, reputation=reputation, message_thread_id=7)
    bot.send_message.assert_awaited_once_with(
        CHAT, text, ephemeral_message_parameters=EphemeralMessageParameters(receiver_user_id=21), message_thread_id=7,
    )
    assert result is sent
    assert expired == [(bot, sent, 21)]


async def test_maximum_reputation_warns_on_each_attempt_and_expires(monkeypatch):
    from community_bot.reputation import REPUTATION_MAX_NOTICE, REPUTATION_MIN_NOTICE

    first, second = [
        Message(message_id=0, ephemeral_message_id=ephemeral_id, chat=Chat(id=CHAT, type="supergroup"), date=1000)
        for ephemeral_id in (41, 42)
    ]
    bot = SimpleNamespace(
        send_rich_message=AsyncMock(side_effect=[first, None, second]),
        delete_ephemeral_message=AsyncMock(),
    )
    sleep = AsyncMock()
    monkeypatch.setattr(recipient_errors, "sleep", sleep)

    for text in (REPUTATION_MAX_NOTICE, REPUTATION_MIN_NOTICE, REPUTATION_MAX_NOTICE, REPUTATION_MIN_NOTICE):
        await recipient_errors.send_reputation_error(bot, CHAT, 21, text)

    assert [call.kwargs["rich_message"].blocks[0].text for call in bot.send_rich_message.await_args_list] == [
        REPUTATION_MAX_NOTICE, REPUTATION_MIN_NOTICE, REPUTATION_MAX_NOTICE,
    ]
    tasks = [recipient_errors._expirations[(id(bot), CHAT, 21, ephemeral_id)] for ephemeral_id in (41, 42)]
    await asyncio.gather(*tasks)
    assert [call.args for call in sleep.await_args_list] == [(15,), (15,)]
    assert [call.kwargs for call in bot.delete_ephemeral_message.await_args_list] == [
        {"chat_id": CHAT, "receiver_user_id": 21, "ephemeral_message_id": ephemeral_id}
        for ephemeral_id in (41, 42)
    ]
