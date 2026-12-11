"""Pet hunger and thirst should gate abilities, never the recovery path."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from test_nora_game import content, request

from community_bot import cabinet_api, pet_video
from community_bot.database import Database
from community_bot.pet_care import HUNGER_DECAY_PER_HOUR, THIRST_DECAY_PER_HOUR, care_error, needs_care
from community_bot.routers import pets
from community_bot.routers.nora import assistant_access_error


@pytest.mark.asyncio
async def test_pet_care_decays_twice_as_fast(tmp_path):
    db = Database(tmp_path / "pet-decay.sqlite3")
    await db.initialize()
    await db.ensure_user(1)
    await db.add_cookies(1, 10, "test")
    assert (await db.purchase_pet(1, "cat", "Кот", 1))[0]
    past = (datetime.now(UTC) - timedelta(hours=2, minutes=2)).isoformat()
    await db.execute(
        "UPDATE pets SET hunger=80,thirst=80,last_tick_at=? WHERE user_id=1", (past,),
    )
    pet = await db.get_pet(1)
    assert (HUNGER_DECAY_PER_HOUR, THIRST_DECAY_PER_HOUR) == (4, 6)
    assert (pet["hunger"], pet["thirst"]) == (72, 68)


@pytest.mark.asyncio
async def test_low_either_stat_locks_level_abilities_and_recovers_with_supplies(tmp_path):
    db = Database(tmp_path / "pet-care.sqlite3")
    await db.initialize()
    await db.ensure_user(1)
    await db.add_cookies(1, 10, "test")
    assert (await db.purchase_pet(1, "cat", "Кот", 1))[0]
    await db.execute("UPDATE pet_development SET stage=10,level=3 WHERE user_id=1")
    queue = pet_video.PetVideoQueue(db)
    for hunger, thirst in [(49, 100), (100, 49)]:
        await db.execute(
            "UPDATE pets SET hunger=?,thirst=?,mood=20 WHERE user_id=1",
            (hunger, thirst),
        )
        pet = await db.get_pet(1)
        assert needs_care(pet)
        assert "50" in care_error(pet)
        assert "50" in await assistant_access_error(1, db)
        assert "50" in await queue._access_error(1)
        ok, message = await db.stroke_pet(1)
        assert not ok and "50" in message
        assert not (await db.rename_pet(1, "Новое имя"))
        with pytest.raises(ValueError, match="50"):
            await cabinet_api.pet_prepare(request(db, 1, {"action": "rename", "name": "Имя"}))

    await db.execute(
        "UPDATE pets SET hunger=40,thirst=30,food_units=1,water_units=1 WHERE user_id=1",
    )
    assert (await db.use_pet_supply(1, "food"))[0]
    assert "50" in await assistant_access_error(1, db)
    assert (await db.use_pet_supply(1, "water"))[0]
    pet = await db.get_pet(1)
    assert (pet["hunger"], pet["thirst"]) == (60, 50)
    assert not needs_care(pet)
    assert await assistant_access_error(1, db) is None
    assert await queue._access_error(1) is None
    assert content(await cabinet_api.pet_prepare(
        request(db, 1, {"action": "rename", "name": "Котик"}),
    ))["token"]


@pytest.mark.asyncio
async def test_old_pet_intent_cannot_bypass_care_threshold(tmp_path):
    db = Database(tmp_path / "pet-intent.sqlite3")
    await db.initialize()
    await db.ensure_user(1)
    await db.add_cookies(1, 10, "test")
    assert (await db.purchase_pet(1, "cat", "Кот", 1))[0]
    token = content(await cabinet_api.pet_prepare(
        request(db, 1, {"action": "rename", "name": "Друг"}),
    ))["token"]
    await db.execute("UPDATE pets SET hunger=49 WHERE user_id=1")
    reply = await cabinet_api.pet_action(request(db, 1, {"token": token}))
    assert reply.status == 409
    assert "50" in content(reply)["message"]
    assert (await db.get_pet(1, settle=False))["name"] == "Кот"


@pytest.mark.parametrize("kind", ["food", "water"])
@pytest.mark.parametrize("chat_type", ["supergroup", "private"])
async def test_supply_refreshes_card_without_posting_in_group(kind, chat_type, monkeypatch):
    pet = {"name": "Кот", "species": "cat"}
    db = SimpleNamespace(use_pet_supply=AsyncMock(return_value=(True, None, pet)))
    message = SimpleNamespace(chat=SimpleNamespace(type=chat_type), answer=AsyncMock())
    callback = SimpleNamespace(
        data=f"pet:use:{kind}", message=message, from_user=SimpleNamespace(id=21), answer=AsyncMock(),
    )
    refresh = AsyncMock()
    monkeypatch.setattr(pets, "refresh_pet_card", refresh)
    settings = SimpleNamespace()
    await pets.use_supply(callback, db, settings)
    db.use_pet_supply.assert_awaited_once_with(21, kind)
    callback.answer.assert_awaited_once_with("Готово!")
    refresh.assert_awaited_once_with(message, pet, db, settings)
    assert message.answer.await_count == (1 if chat_type == "private" else 0)


@pytest.mark.parametrize("layout", ["rich", "photo", "text"])
async def test_group_pet_card_and_updates_stay_with_owner(tmp_path, layout):
    from aiogram.exceptions import TelegramBadRequest
    from aiogram.methods import SendMessage
    from aiogram.types import Chat, Message, PhotoSize, RichBlockPhoto, RichMessage, User

    db = Database(tmp_path / "pet-card.sqlite3")
    await db.initialize()
    await db.ensure_user(21)
    await db.add_cookies(21, 10, "test")
    assert (await db.purchase_pet(21, "cat", "Булочка", 1))[0]
    pet = await db.get_pet(21, settle=False)
    owner = User(id=21, is_bot=False, first_name="Аня")
    chat = Chat(id=-100123, type="supergroup", is_forum=True)
    alert = Message(message_id=0, date=datetime.now(UTC), chat=chat, ephemeral_message_id=74, receiver_user=owner)
    bot = SimpleNamespace(
        send_rich_message=AsyncMock(return_value=alert),
        send_photo=AsyncMock(return_value=alert),
        send_message=AsyncMock(return_value=alert),
        edit_ephemeral_message_text=AsyncMock(),
        edit_ephemeral_message_caption=AsyncMock(),
        edit_message_text=AsyncMock(),
    )
    reject = TelegramBadRequest(SendMessage(chat_id=chat.id, text="test"), "layout rejected")
    if layout != "rich":
        bot.send_rich_message.side_effect = reject
    if layout == "text":
        bot.send_photo.side_effect = reject
    request = Message(
        message_id=10, date=datetime.now(UTC), chat=chat, from_user=owner,
        message_thread_id=5, is_topic_message=True,
    ).as_(bot)
    await pets.send_pet_card(request, pet, db)

    for method in (bot.send_rich_message, bot.send_photo, bot.send_message):
        for call in method.await_args_list:
            assert call.kwargs["ephemeral_message_parameters"].receiver_user_id == 21
            assert call.kwargs["message_thread_id"] == 5
    assert await db.get_ui_owner(chat.id, 0) is None

    photo = PhotoSize(file_id="returned-photo", file_unique_id="photo", width=90, height=90)
    if layout == "rich":
        blocks = bot.send_rich_message.await_args.kwargs["rich_message"].blocks
        actions = {btn.callback_data for block in blocks if block.type == "buttons" for btn in block.buttons}
        assert {"pet:use:food", "pet:use:water", "recipient-error:close:21"} <= actions
        alert = alert.model_copy(update={"rich_message": RichMessage(blocks=[RichBlockPhoto(photo=[photo])])})
    elif layout == "photo":
        alert = alert.model_copy(update={"photo": [photo]})

    await pets.refresh_pet_card(alert.as_(bot), pet, db)
    editor = bot.edit_ephemeral_message_caption if layout == "photo" else bot.edit_ephemeral_message_text
    assert editor.await_args.args == (chat.id, 21, 74)
    if layout == "rich":
        assert editor.await_args.kwargs["rich_message"].blocks[0].photo.media == "returned-photo"
    bot.edit_message_text.assert_not_awaited()


async def test_expedition_notice_stays_with_pet_owner(monkeypatch):
    from community_bot.expedition import ExpeditionLoot, announce_expedition_result
    from community_bot.widget_notifications import send_service_notification

    notification = AsyncMock(spec=send_service_notification)
    monkeypatch.setattr("community_bot.widget_notifications.send_service_notification", notification)
    bot = SimpleNamespace(send_rich_message=AsyncMock(return_value=None), send_message=AsyncMock())
    db = SimpleNamespace(claim_expedition_notice=AsyncMock(side_effect=[{"updated_at": "today"}, None]))
    args = (bot, db, SimpleNamespace(community_chat_id=-100123), 21, {"name": "Булочка", "species": "cat"},
            ExpeditionLoot(kind="cookies", amount=3))
    assert await announce_expedition_result(*args)
    assert not await announce_expedition_result(*args)
    bot.send_rich_message.assert_awaited_once()
    request = bot.send_rich_message.await_args
    assert request.kwargs["ephemeral_message_parameters"].receiver_user_id == 21
    assert "Булочка" in repr(request.kwargs["rich_message"].blocks)
    bot.send_message.assert_not_awaited()
    notification.assert_awaited_once()
    assert notification.await_args.args[2] == 21


@pytest.mark.asyncio
async def test_miniapp_care_reports_committed_deltas_and_existing_stroke_cooldown(tmp_path):
    from community_bot import nora_game_api

    db = Database(tmp_path / "pet-feedback.sqlite3")
    await db.initialize()
    for uid in (1, 2):
        await db.ensure_user(uid)
        await db.add_cookies(uid, 10, "test")
        assert (await db.purchase_pet(uid, "cat", "Кот", 1))[0]
    await db.execute("UPDATE pets SET hunger=95,thirst=80,mood=45,food_units=1,water_units=1 WHERE user_id=1")

    token = content(await cabinet_api.pet_prepare(request(db, 1, {"action": "all"})))["token"]
    result = content(await cabinet_api.pet_action(request(db, 1, {"token": token})))
    assert result["ok"] and result["care_gain"] == {"hunger": 5, "thirst": 20}
    replay = content(await cabinet_api.pet_action(request(db, 1, {"token": token})))
    assert not replay["ok"] and "care_gain" not in replay

    stroke = content(await nora_game_api.stroke_companion(request(db, 1)))
    assert stroke["ok"] and stroke["care_gain"] == {"mood": 50}
    owner_pet = await cabinet_api.pet_data(db, {"user_id": 1}, development=True)
    assert owner_pet["stroke_ready_at"] == stroke["stroke_ready_at"]
    assert (await cabinet_api.pet_data(db, {"user_id": 2}, development=True))["stroke_ready_at"] is None
    blocked = content(await nora_game_api.stroke_companion(request(db, 1)))
    assert not blocked["ok"] and "care_gain" not in blocked
    assert blocked["stroke_ready_at"] == stroke["stroke_ready_at"]
    await db.set_bot_state("pet_stroke:1", (datetime.now(UTC) - timedelta(hours=2)).isoformat())
    assert await db.pet_stroke_ready_at(1) is None
