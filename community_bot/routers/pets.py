from __future__ import annotations

import html
from pathlib import Path

from aiogram import F, Router
from aiogram.exceptions import TelegramBadRequest, TelegramNotFound
from aiogram.fsm.context import FSMContext
from aiogram.types import (
    CallbackQuery,
    FSInputFile,
    InlineKeyboardMarkup,
    InputMediaPhoto,
    InputRichBlockDetails,
    InputRichBlockParagraph,
    InputRichMessage,
    Message,
)

from community_bot.aliases import command_or_alias
from community_bot.blocks import cover_file
from community_bot.config import Settings
from community_bot.database import Database
from community_bot.ephemeral import delete_user_command
from community_bot.expedition import (
    ExpeditionLoot,
    announce_expedition_result,
    parse_loot,
    remaining_label,
)
from community_bot.keyboards import flow_reply_keyboard, ibtn, pet_keyboard, shop_category_keyboard
from community_bot.menu_art import menu_cover
from community_bot.pet_care import care_error, needs_care
from community_bot.pets_talk import SPECIES, aftercare_line, pet_pronouns, species_meta
from community_bot.private_rich import standalone_rich_message, text_blocks
from community_bot.recipient_errors import message_error, send_error
from community_bot.recipient_panel import GROUP_TYPES, edit_panel, send_panel
from community_bot.reply_rich import bot_publication
from community_bot.shop_catalog import shop_header_lines, shop_prices_for
from community_bot.states import PetFlow
from community_bot.ui_owner import bind_ui_owner

router = Router(name="pets")

ASSETS = Path(__file__).resolve().parent.parent.parent / "assets" / "pets"


def _bar(value: int) -> str:
    filled = max(0, min(10, round(value / 10)))
    return "█" * filled + "░" * (10 - filled)


def pet_photo(species: str) -> FSInputFile | None:
    modern = menu_cover(f"pet_{species}")
    if modern:
        return FSInputFile(modern)
    fallback = ASSETS / f"{species}.png"
    return FSInputFile(fallback) if fallback.is_file() else None


def pet_text(pet: dict[str, object], timezone: str = "Europe/Moscow") -> str:
    emoji, species = species_meta(str(pet["species"]))
    words = pet_pronouns(str(pet["species"]))
    hunger = int(pet["hunger"])
    thirst = int(pet["thirst"])
    mood = int(pet["mood"])
    sleeping = bool(int(pet["sleeping"]))
    status = f"💤 {words['sleep_status']}" if sleeping else f"✨ {words['awake']}"
    notice = "🔒 Нужен уход: сытость и вода ≥ 50.\n" if needs_care(pet) else ""
    until = str(pet.get("expedition_until") or "")
    expedition = (
        f"🗺 В экспедиции · {remaining_label(until, timezone)}"
        if until else "🗺 Экспедиция · 24 часа"
    )
    return (
        f"{emoji} <b>{html.escape(str(pet['name']))}</b> · {species}\n"
        f"{status}\n\n"
        f"🍗 <code>{_bar(hunger)}</code> <b>{hunger}/100</b>\n"
        f"💧 <code>{_bar(thirst)}</code> <b>{thirst}/100</b>\n"
        f"😊 <code>{_bar(mood)}</code> <b>{mood}/100</b>\n"
        f"🎒 Припасы: {pet['food_units']} еды · {pet['water_units']} воды\n"
        f"{notice}{expedition}"
    )


def _pet_help(pet: dict[str, object]) -> str:
    words = pet_pronouns(str(pet["species"]))
    expedition = (
        f"{words['returned'].capitalize()} — личное уведомление в чате и в личке. "
        "Можно вернуть питомца раньше без находки. Потраченные ресурсы не возвращаются."
        if pet.get("expedition_until") else
        "Поход длится 24 часа. Расход: 60 сытости, 60 воды и 40 настроения. "
        "Настроение влияет на шанс и размер находки; возможна неудача."
    )
    return (
        "Питомец находит сезонные вещи, коллекционные награды и призы с мероприятий.\n"
        "Для доступа к возможностям сытость и вода должны быть не ниже 50. "
        "Кормление и поилка доступны.\n"
        f"{expedition}\n"
        "Печеньки питомец приносит только из экспедиции."
    )


def _pet_rich(pet: dict[str, object], text: str, photo: FSInputFile | str | None) -> InputRichMessage:
    blocks = [{"type": "photo", "photo": {"type": "photo", "media": photo}}] if photo else []
    return InputRichMessage(blocks=[
        *blocks,
        *text_blocks(text, "HTML", compact=False),
        InputRichBlockDetails(
            summary="Как это работает?",
            blocks=[InputRichBlockParagraph(text=_pet_help(pet))],
        ),
    ])


async def _maybe_announce(message: Message, db: Database, settings: Settings, pet: dict[str, object]) -> None:
    sent = pet.get("expedition_notice_sent")
    if sent is None:
        sent = 1
    if not pet.get("expedition_done") and int(sent):
        return
    raw_loot = pet.get("expedition_loot")
    loot = ExpeditionLoot.from_mapping(raw_loot) if isinstance(raw_loot, dict) else parse_loot(str(raw_loot or ""))
    if loot is None:
        await db.claim_expedition_notice(int(pet["user_id"]))
        return
    await announce_expedition_result(message.bot, db, settings, int(pet["user_id"]), pet, loot)


async def send_pet_card(
    message: Message,
    pet: dict[str, object],
    db: Database | None = None,
    settings: Settings | None = None,
) -> Message | None:
    if message.chat.type in GROUP_TYPES:
        return await _group_pet_card(message, pet, settings, edit=False)
    timezone = settings.timezone if settings else "Europe/Moscow"
    text = pet_text(pet, timezone)
    photo = pet_photo(str(pet["species"]))
    sent: Message | None = None
    markup = pet_keyboard(pet)
    try:
        sent = await message.answer(
            rich_message=_pet_rich(pet, text, photo or cover_file("pet")),
            reply_markup=markup,
        )
    except (TelegramBadRequest, TelegramNotFound, ValueError, TypeError):
        # Never make the optional Rich layout a prerequisite for accessing the pet.
        pass
    if sent is None and photo:
        try:
            sent = await message.answer_photo(photo, caption=text, parse_mode="HTML", reply_markup=markup)
        except TelegramBadRequest:
            sent = None
    if sent is None:
        cover = cover_file("pet")
        if cover:
            try:
                sent = await message.answer_photo(cover, caption=text, parse_mode="HTML", reply_markup=markup)
            except TelegramBadRequest:
                sent = None
    if sent is None:
        with standalone_rich_message(), bot_publication():
            sent = await message.answer(text, parse_mode="HTML", reply_markup=markup)
    if db and message.from_user:
        await bind_ui_owner(db, sent, message.from_user.id, "pet")
    return sent


async def _group_pet_card(message, pet, settings, *, edit):
    text = pet_text(pet, settings.timezone if settings else "Europe/Moscow")
    previous = getattr(message, "rich_message", None) if edit else None
    existing = next((block.photo[-1].file_id for block in previous.blocks
                     if block.type == "photo" and block.photo), None) if previous else None
    photo = existing or pet_photo(str(pet["species"])) or cover_file("pet")
    deliver = edit_panel if edit else send_panel
    return await deliver(
        message, int(pet["user_id"]), text, rich=_pet_rich(pet, text, photo), photo=photo,
        reply_markup=pet_keyboard(pet), parse_mode="HTML",
    )


async def refresh_pet_card(
    target: Message,
    pet: dict[str, object],
    db: Database | None = None,
    settings: Settings | None = None,
) -> None:
    if target.chat.type in GROUP_TYPES:
        await _group_pet_card(target, pet, settings, edit=True)
        return
    timezone = settings.timezone if settings else "Europe/Moscow"
    text = pet_text(pet, timezone)
    photo = pet_photo(str(pet["species"]))
    markup = pet_keyboard(pet)
    if getattr(target, "rich_message", None):
        try:
            await target.edit_text(
                rich_message=_pet_rich(pet, text, photo or cover_file("pet")),
                reply_markup=markup,
            )
            return
        except (TelegramBadRequest, TelegramNotFound, ValueError, TypeError) as error:
            if "message is not modified" in str(error).casefold():
                return
    if photo:
        try:
            await target.edit_media(
                InputMediaPhoto(media=photo, caption=text, parse_mode="HTML"),
                reply_markup=markup,
            )
            return
        except TelegramBadRequest:
            pass
    try:
        await target.edit_caption(caption=text, parse_mode="HTML", reply_markup=markup)
        return
    except TelegramBadRequest:
        pass
    try:
        await target.edit_text(text, parse_mode="HTML", reply_markup=markup)
    except TelegramBadRequest:
        await send_pet_card(target, pet, db, settings)


async def _show_pet(
    message: Message,
    db: Database,
    user_id: int,
    settings: Settings,
    *,
    replace: bool = False,
) -> None:
    pet = await db.get_pet(user_id)
    if not pet:
        text = "У вас пока нет питомца. Откройте магазин снизу."
        if message.chat.type in GROUP_TYPES:
            await send_error(
                message.bot, message.chat.id, user_id, text, dismissible=True,
                message_thread_id=message.message_thread_id if message.is_topic_message else None,
            )
            return
        if replace:
            from community_bot.blocks import replace_block

            await replace_block(message, "pet", text, parse_mode="HTML")
            return
        await message_error(message, text)
        return
    await _maybe_announce(message, db, settings, pet)
    if replace:
        await refresh_pet_card(message, pet, db, settings)
        return
    await send_pet_card(message, pet, db, settings)


@router.message(command_or_alias("pet"))
@router.message(F.chat.type == "private", F.text.in_({"🐾 Тамагочи", "🐾 Питомец"}))
async def show_pet(message: Message, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    await _show_pet(message, db, message.from_user.id, settings)


async def _pet_prompt(callback, text):
    if callback.message.chat.type in GROUP_TYPES:
        cancel = InlineKeyboardMarkup(inline_keyboard=[[ibtn("Отмена", "flow:cancel", "danger")]])
        await send_panel(callback.message, callback.from_user.id, text, reply_markup=cancel)
    else:
        await callback.message.answer(f"{text} Чтобы отменить, откройте меню.", reply_markup=flow_reply_keyboard())


async def _pet_notice(message, text, **kwargs):
    if message.chat.type in GROUP_TYPES:
        await message_error(message, text, dismissible=True, deduplicate=False, **kwargs)
    else:
        await message.answer(text, **kwargs)


@router.callback_query(F.data.startswith("pet:species:"))
async def choose_species(callback: CallbackQuery, state: FSMContext, db: Database, settings: Settings) -> None:
    if not callback.data or not callback.message:
        return
    if not await db.feature_enabled("tamagotchi"):
        await callback.answer("Питомцы временно выключены администрацией.", show_alert=True)
        return
    parts = callback.data.split(":")
    if len(parts) != 4:
        await callback.answer("Откройте покупку питомца заново.", show_alert=True)
        return
    _, _, species, token = parts
    if species not in SPECIES:
        await callback.answer("Неизвестный питомец.", show_alert=True)
        return
    intent = await db.get_wallet_intent(callback.from_user.id, token)
    if not intent or intent["item"] != "tamagotchi" or intent["target_id"] != callback.from_user.id:
        await callback.answer("Покупка устарела или уже выполнена. Откройте магазин заново.", show_alert=True)
        return
    price = int(intent["price"])
    await state.set_state(PetFlow.name)
    await state.set_data({
        "pet_species": species, "pet_price": price, "purchase_intent": token, "flow_kind": "pet_name",
    })
    await callback.answer()
    emoji, label, _gender = SPECIES[species]
    words = pet_pronouns(species)
    await _pet_prompt(
        callback,
        f"Вы выбрали {emoji} {label}. Как {words['name_how']} назвать? До 24 символов.",
    )


@router.message(PetFlow.name)
async def create_pet(message: Message, state: FSMContext, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    name = (message.text or "").strip()
    if not 1 <= len(name) <= 24:
        await message_error(message, "Имя должно содержать от 1 до 24 символов.")
        return
    if message.chat.type in GROUP_TYPES:
        await delete_user_command(message, message.bot)
    data = await state.get_data()
    if not data.get("purchase_intent"):
        await message_error(message, "Покупка устарела. Откройте магазин заново.")
        return
    species = str(data["pet_species"])
    price = int(data["pet_price"])
    ok, error = await db.purchase_pet(
        message.from_user.id, species, name, price, intent_id=str(data["purchase_intent"]),
    )
    await state.clear()
    if not ok:
        await message_error(message, error)
        return
    from community_bot.life import unlock

    await unlock(db, message.from_user.id, "first_pet")
    pet = await db.get_pet(message.from_user.id, settle=False)
    assert pet is not None
    await _pet_notice(
        message,
        f"✅ {SPECIES[species][0]} <b>{html.escape(name)}</b> теперь живёт у вас. Списано {price} 🍪.",
        parse_mode="HTML",
    )
    await send_pet_card(message, pet, db, settings)


@router.callback_query(F.data.startswith("pet:custom"))
@router.callback_query(F.data.startswith("pet:look"))
async def stale_pet_custom(callback: CallbackQuery) -> None:
    await callback.answer(
        "Кастомизация питомца больше недоступна. Питомец ищет находки в экспедициях.", show_alert=True,
    )


@router.callback_query(F.data.startswith("pet:use:"))
async def use_supply(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.data or not callback.message:
        return
    kind = callback.data.rsplit(":", 1)[1]
    ok, error, pet = await db.use_pet_supply(callback.from_user.id, kind)
    if not ok or not pet:
        await callback.answer(error, show_alert=True)
        return
    await callback.answer("Готово!")
    await refresh_pet_card(callback.message, pet, db, settings)
    if callback.message.chat.type == "private":
        await callback.message.answer(aftercare_line(pet, kind))


@router.callback_query(F.data == "pet:rename")
async def begin_rename(callback: CallbackQuery, state: FSMContext, db: Database) -> None:
    if not callback.message:
        return
    pet = await db.get_pet(callback.from_user.id)
    if pet and (error := care_error(pet)):
        await callback.answer(error, show_alert=True)
        return
    await state.set_state(PetFlow.rename)
    await state.set_data({"flow_kind": "pet_rename"})
    await callback.answer()
    words = pet_pronouns(str((pet or {}).get("species") or ""))
    await _pet_prompt(callback, f"Введите новое имя — до 24 символов. Сейчас зовут {words['pet_acc']}.")


@router.message(PetFlow.rename)
async def rename_pet(message: Message, state: FSMContext, db: Database) -> None:
    if not message.from_user:
        return
    name = (message.text or "").strip()
    if not 1 <= len(name) <= 24:
        await message_error(message, "Имя должно содержать от 1 до 24 символов.")
        return
    if message.chat.type in GROUP_TYPES:
        await delete_user_command(message, message.bot)
    pet = await db.get_pet(message.from_user.id)
    if pet and (error := care_error(pet)):
        await state.clear()
        await message_error(message, error)
        return
    if not await db.rename_pet(message.from_user.id, name):
        await state.clear()
        await message_error(message, "Питомец не найден.")
        return
    await state.clear()
    words = pet_pronouns(str((pet or {}).get("species") or ""))
    await _pet_notice(
        message,
        f"✅ Теперь {words['pet_acc']} зовут {html.escape(name)}.",
        parse_mode="HTML",
    )


@router.callback_query(F.data == "pet:expedition")
async def pet_expedition(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.message:
        return
    pet = await db.get_pet(callback.from_user.id)
    until = str((pet or {}).get("expedition_until") or "")
    if until:
        left = remaining_label(until, settings.timezone)
        await callback.answer(f"Питомец ещё в экспедиции ({left}).", show_alert=True)
        return
    ok, error, _reward = await db.start_expedition(callback.from_user.id, timezone=settings.timezone)
    if not ok:
        await callback.answer(error, show_alert=True)
        return
    from community_bot.life import unlock

    await unlock(db, callback.from_user.id, "expedition")
    await callback.answer("Питомец ушёл искать редкие вещи на 24 часа.")
    pet = await db.get_pet(callback.from_user.id, settle=False)
    if pet:
        await refresh_pet_card(callback.message, pet, db, settings)


@router.callback_query(F.data.startswith("pet:return:"))
async def pet_return(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.message or not callback.data:
        return
    until = callback.data.removeprefix("pet:return:")
    ok, message = await db.cancel_expedition(callback.from_user.id, until)
    await callback.answer(message, show_alert=not ok)
    pet = await db.get_pet(callback.from_user.id, settle=False)
    if ok and pet:
        await refresh_pet_card(callback.message, pet, db, settings)


@router.callback_query(F.data == "pet:shop")
async def pet_shop(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.message or not callback.from_user:
        await callback.answer()
        return
    user = await db.get_user(callback.from_user.id)
    if not user:
        await callback.answer("Сначала откройте /start.", show_alert=True)
        return
    category = await db.get_shop_category("pets")
    items = await db.list_shop_items("pets", enabled_only=True, priced_only=True)
    prices = shop_prices_for(user, settings.restricted_reputation_threshold, await db.priced_shop_map())
    await callback.answer()
    header = shop_header_lines(await db.shop_header())
    title = str((category or {}).get("title") or "🐾 Питомец")
    intro = str((category or {}).get("description") or "")
    sent = await send_panel(
        callback.message, callback.from_user.id,
        f"{header}{title}\nБаланс: {user['cookies']} 🍪\n\n{intro}",
        parse_mode="HTML",
        reply_markup=shop_category_keyboard("pets", prices, items=items),
    )
    await bind_ui_owner(db, sent, callback.from_user.id, "shop")
