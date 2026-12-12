from __future__ import annotations

import re
import time
from datetime import UTC, datetime

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramNotFound
from aiogram.filters import Command, CommandObject, Filter
from aiogram.fsm.context import FSMContext
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputRichBlockButtons,
    InputRichBlockParagraph,
    InputRichMessage,
    Message,
    RichMessageButton,
    RichTextBold,
    RichTextButton,
)

from community_bot.aliases import command_or_alias
from community_bot.blocks import cover_file, replace_block
from community_bot.config import Settings
from community_bot.database import Database
from community_bot.ephemeral import delete_user_command, keep_in_chat
from community_bot.group_friendship import DECISION_PREFIX, group_friend_decision, group_profile_friend
from community_bot.group_profile import (
    FRIEND_PREFIX,
    _avatar,
    edit_group_profile_rich,
    restore_group_profile_card,
    send_group_profile,
)
from community_bot.helpers import (
    can_view_profile,
    format_warn_entry,
    register_telegram_user,
    render_profile,
    resolve_command_target,
)
from community_bot.keyboards import (
    close_btn,
    compact_profile_keyboard,
    flow_reply_keyboard,
    ibtn,
    profile_keyboard,
    public_profile_keyboard,
)
from community_bot.library_rich import register_library_handlers
from community_bot.media_cache import profile_photo_input
from community_bot.music_library import PREFIX, change_collection, profile_music_button
from community_bot.private_rich import text_blocks
from community_bot.profile_fields import PROFILE_LINKS, parse_birth_date
from community_bot.profile_track import audio_block, get_track
from community_bot.profile_visibility import visible_fields
from community_bot.recipient_errors import send_error
from community_bot.recipient_panel import GROUP_TYPES, callback_reply, close_panel, personal_reply, send_panel
from community_bot.reply_rich import bot_publication
from community_bot.routers.flows import restore_private_menu
from community_bot.rule_sanctions import active_warnings, case_history
from community_bot.shop_catalog import gift_price, shop_prices_for
from community_bot.states import ProfileEdit
from community_bot.ui_owner import bind_ui_owner

router = Router(name="profile")
register_library_handlers(router)

PROFILE_LINK_COMMAND = Command(*PROFILE_LINKS)
PROFILE_LINK_CALLBACK = re.compile(r"^gprofile:(tgk|twitch):([0-9]+)$")


@router.callback_query(F.data.startswith(PREFIX))
async def save_profile_music(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    from community_bot.access import private_allowed

    uid = callback.from_user.id
    if not isinstance(callback.message, Message) or (
        callback.message.chat.type != "private" and callback.message.chat.id != settings.community_chat_id
    ):
        await callback.answer("Карточка недоступна.", show_alert=True)
        return
    try:
        raw_target, revision = callback.data[len(PREFIX):].split(":")
        target_id = int(raw_target)
    except (AttributeError, TypeError, ValueError):
        await callback.answer("Карточка недоступна.", show_alert=True)
        return
    actor = await db.get_user(uid)
    target = await db.get_user(target_id)
    if not actor or not actor.get("city") or not await private_allowed(db, settings, uid) or not target:
        await callback.answer("Трек недоступен.", show_alert=True)
        return
    blocked = await db.fetchone(
        "SELECT 1 FROM mini_friend_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)",
        (uid, target_id, target_id, uid),
    )
    if uid != target_id and (blocked or "track" not in await visible_fields(db, target, uid)):
        await callback.answer("Трек недоступен.", show_alert=True)
        return
    try:
        await change_collection(db, uid, target_id=target_id, revision=revision, saved=True)
    except ValueError as error:
        await callback.answer(str(error), show_alert=True)
        return
    await callback.answer("✓ Трек в Моих треках")



async def _send_profile_link_prompt(
    message: Message, owner_id: int, platform: str, *, callback_id: str | None = None,
) -> Message | None:
    link = PROFILE_LINKS[platform]
    text = (
        f"🔗 {link.label}\n"
        f"Чтобы сохранить или заменить ссылку, отправь /{platform} и ссылку одним сообщением.\n"
        f"Например: /{platform} {link.example.split(' или ')[0]}\n"
        f"Чтобы удалить ссылку, отправь /{platform} удалить."
    )
    return await send_panel(message, owner_id, text, callback_id=callback_id)


async def _profile_link_result(message: Message, text: str) -> None:
    if message.chat.type not in GROUP_TYPES:
        await message.answer(text)
        return
    options = {"message_thread_id": message.message_thread_id if message.is_topic_message else None}
    if message.ephemeral_message_id is not None:
        options["reply_parameters"] = message.as_reply_parameters()
    await send_error(message.bot, message.chat.id, message.from_user.id, text, deduplicate=False, **options)


async def _save_profile_link(message: Message, db: Database, platform: str, raw: str) -> bool:
    link = PROFILE_LINKS[platform]
    try:
        url = link.normalize(raw)
        await db.update_profile(message.from_user.id, link.field, raw)
    except ValueError as error:
        await _profile_link_result(message, f"{error}. Попробуй ещё раз: /{platform} ссылка.")
        return False
    await _profile_link_result(
        message, f"✅ Ссылка {link.label} сохранена. Открой профиль, чтобы увидеть её у имени."
        if url else f"✅ Ссылка {link.label} удалена из профиля.",
    )
    return True


@router.callback_query(F.data.regexp(PROFILE_LINK_CALLBACK))
async def request_profile_link(callback: CallbackQuery, db: Database) -> None:
    match = PROFILE_LINK_CALLBACK.fullmatch(callback.data or "")
    if not match or not isinstance(callback.message, Message):
        await callback.answer("Карточка недоступна.", show_alert=True)
        return
    platform, raw_id = match.groups()
    label = PROFILE_LINKS[platform].label
    if int(raw_id) != callback.from_user.id:
        await callback.answer(f"Установить ссылку {label} может только владелец профиля.", show_alert=True)
        return
    if not await db.get_user(callback.from_user.id):
        await callback.answer("Профиль не найден.", show_alert=True)
        return
    try:
        prompt = await _send_profile_link_prompt(
            callback.message, callback.from_user.id, platform, callback_id=callback.id,
        )
    except TelegramAPIError:
        prompt = None
    await callback.answer(
        "" if prompt else f"Вызови /{platform}, чтобы настроить ссылку.", show_alert=prompt is None,
    )


@router.message(PROFILE_LINK_COMMAND)
async def change_own_profile_link(message: Message, db: Database, command: CommandObject) -> None:
    if not message.from_user:
        return
    await register_telegram_user(db, message.from_user)
    if message.chat.type in GROUP_TYPES and message.ephemeral_message_id is None:
        if not await delete_user_command(message, message.bot):
            await _profile_link_result(message, f"Открой личный чат с Норой и используй /{command.command} там.")
            return
    if command.args:
        await _save_profile_link(message, db, command.command, command.args)
    else:
        await _send_profile_link_prompt(message, message.from_user.id, command.command)


class PendingProfileLinkReply(Filter):
    """Match an actual stored prompt, even if Telegram omits its text for Rich replies."""

    async def __call__(self, message: Message, db: Database) -> bool:
        source = message.reply_to_message
        if not source or not message.text:
            return False
        prompt = await db.fetchone(
            "SELECT 1 FROM profile_tgk_prompts WHERE chat_id=? AND message_id=?",
            (message.chat.id, source.message_id),
        )
        return prompt is not None


@router.message(F.text, PendingProfileLinkReply())
async def save_profile_link_reply(message: Message, db: Database) -> None:
    if not message.from_user or not message.reply_to_message:
        return
    prompt = await db.fetchone(
        "SELECT user_id,expires_at,platform FROM profile_tgk_prompts WHERE chat_id=? AND message_id=?",
        (message.chat.id, message.reply_to_message.message_id),
    )
    if not prompt:
        return
    platform = prompt["platform"]
    if int(prompt["user_id"]) != message.from_user.id:
        await _profile_link_result(message, "Изменить ссылку может только владелец профиля.")
        return
    if message.chat.type in GROUP_TYPES and message.ephemeral_message_id is None:
        await delete_user_command(message, message.bot)
    expired = str(prompt["expires_at"]) <= datetime.now(UTC).isoformat()
    if expired:
        await _profile_link_result(message, f"Запрос устарел. Вызови /{platform} ещё раз.")
    if expired or await _save_profile_link(message, db, platform, message.text or ""):
        await db.execute(
            "DELETE FROM profile_tgk_prompts WHERE chat_id=? AND message_id=?",
            (message.chat.id, message.reply_to_message.message_id),
        )


async def send_profile_card(
    message: Message,
    user: dict[str, object],
    settings: Settings,
    *,
    editable: bool,
    text: str,
    replace: bool = False,
    db: Database | None = None,
    show_track: bool | None = None,
) -> Message | None:
    user_id = int(user["user_id"])
    markup = (
        InlineKeyboardMarkup(inline_keyboard=[[close_btn()]])
        if message.chat.type in {"group", "supergroup"}
        else (
            profile_keyboard(user_id, bool(user.get("profile_private")), back_to_menu=message.chat.type == "private")
            if editable
            else public_profile_keyboard(user_id)
        )
    )
    sent: Message | None = None
    if show_track is None:
        show_track = editable or not user.get("profile_private")
    if db and message.chat.type == "private" and show_track:
        track = await get_track(db, user_id)
        if track or (message.from_user and editable):
            name, closing_tag, details = text.partition("</b>")
            if not closing_tag:
                name, details = "", text
            lines = details.split("\n", 2)
            avatar = await _avatar(db, user)
            header = text_blocks(name + closing_tag + "\n".join(lines[:2]), "HTML")
            music = profile_music_button(track, user_id, user_id if editable else -1)
            if music:
                part = RichTextButton(button=music).model_dump(exclude_none=True)
                paragraph = next((block for block in header if block.get("type") == "paragraph"), None)
                if paragraph is not None:
                    value = paragraph["text"]
                    paragraph["text"] = [*(value if isinstance(value, list) else [value]), "  ", part]
                else:
                    header.append({"type": "paragraph", "text": [part]})
            blocks = [
                *([avatar] if avatar else []), *header,
                *([audio_block(track)] if track else []),
                *(text_blocks(lines[2], "HTML") if len(lines) > 2 else []),
            ]
            rich = InputRichMessage(blocks=blocks)
            try:
                if replace:
                    sent = await message.edit_text(rich_message=rich, reply_markup=markup)
                else:
                    sent = await message.answer(rich_message=rich, reply_markup=markup)
            except (TelegramBadRequest, TelegramNotFound):
                pass
            else:
                if message.from_user:
                    await bind_ui_owner(db, sent, user_id if editable else message.from_user.id, "profile")
                return sent
    if replace:
        sent = await replace_block(message, "profile", text, parse_mode="HTML", reply_markup=markup)
        if db and message.from_user:
            await bind_ui_owner(db, sent or message, user_id if editable else message.from_user.id, "profile")
        return sent
    if user.get("avatar_file_id"):
        try:
            if user.get("avatar_media_type") == "video":
                sent = await message.answer_video(
                    str(user["avatar_file_id"]),
                    caption=text,
                    parse_mode="HTML",
                    reply_markup=markup,
                )
            else:
                file_id = str(user["avatar_file_id"])
                photo = await profile_photo_input(db, file_id) if db is not None else file_id
                if photo is not None:
                    sent = await message.answer_photo(photo, caption=text, parse_mode="HTML", reply_markup=markup)
        except TelegramBadRequest:
            sent = None
    if sent is None:
        cover = cover_file("profile") if message.chat.type != "private" else None
        if cover:
            try:
                sent = await message.answer_photo(cover, caption=text, parse_mode="HTML", reply_markup=markup)
            except TelegramBadRequest:
                sent = None
    if sent is None:
        sent = await message.answer(text, parse_mode="HTML", reply_markup=markup)
    if db and message.from_user:
        await bind_ui_owner(db, sent, user_id if editable else message.from_user.id, "profile")
    return sent


@router.message(command_or_alias("profile"))
@router.message(F.chat.type == "private", F.text == "👤 Мой профиль")
async def show_profile(message: Message, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    actor = await register_telegram_user(db, message.from_user)
    target = actor
    if message.chat.type in {"group", "supergroup"}:
        person, args, explicit = await resolve_command_target(message, db)
        if args or (explicit and not person):
            await personal_reply(
                message, "Не нашла профиль этого участника. Попробуй ответить на его сообщение.", short=True,
            )
            return
        if person:
            target = person
        await send_group_profile(message, db, settings, target, message.from_user.id)
        return
    viewer = message.from_user.id
    editable = int(target["user_id"]) == viewer
    fields = await visible_fields(db, target, viewer)
    if not fields and not await can_view_profile(db, settings, viewer, target):
        await personal_reply(message, "🔒 Этот профиль скрыт.", short=True)
        return
    if target.get("profile_private") and not editable:
        from community_bot.helpers import compact_profile_text, role_title

        text = compact_profile_text(target, settings, await role_title(db, target["role"]), fields=fields)
        if "avatar" not in fields:
            target = {**target, "avatar_file_id": None}
    else:
        text = await render_profile(db, settings, target, compact=True)
    await send_profile_card(message, target, settings, editable=editable, text=text, db=db,
                            show_track="track" in fields)


router.callback_query.register(
    group_profile_friend, F.data.startswith(FRIEND_PREFIX), F.message.chat.type.in_({"group", "supergroup"}),
)
router.callback_query.register(
    group_friend_decision, F.data.startswith(DECISION_PREFIX),
    F.message.chat.type.in_({"group", "supergroup", "private"}),
)

LIMITS_CALLBACK = "gprofile:limits:"


async def _limits_price(db: Database, settings: Settings, payer: dict, *, gift: bool = False) -> int | None:
    item = await db.get_shop_item("reset_limits")
    category = await db.get_shop_category(item["category_slug"]) if item else None
    if (not item or not item.get("enabled") or not item.get("price")
            or not category or not category.get("enabled")):
        return None
    if gift:
        return gift_price(item["price"])
    prices = shop_prices_for(
        payer, settings.restricted_reputation_threshold, await db.priced_shop_map(),
    )
    return prices.get("reset_limits")


def _limits_confirmation(
    payer: dict, recipient: dict, price: int, token: str, *, gift: bool,
) -> InputRichMessage:
    uid = int(recipient["user_id"])
    balance = int(payer["cookies"])
    title = "🎁 Подарить восстановление лимитов" if gift else "♻️ Восстановление лимитов"
    if gift:
        name = str(recipient.get("profile_name") or recipient.get("telegram_name")
                   or recipient.get("username") or f"Участник {uid}")
        description = f"Восстановить дневные лимиты пользователю {name[:80]}?\n"
    else:
        description = "Все твои дневные лимиты будут сброшены.\n"
    return InputRichMessage(blocks=[
        InputRichBlockParagraph(text=[RichTextBold(text=title)]),
        InputRichBlockParagraph(
            text=f"{description}Цена: {price} 🍪 · Твой баланс: {balance} 🍪\n"
                 "Таймер 60 секунд между треками останется."
        ),
        InputRichBlockButtons(align="center", buttons=[
            RichMessageButton(text=f"Подтвердить · {price} 🍪", style="success",
                              callback_data=f"{LIMITS_CALLBACK}pay:{uid}:{token}"),
        ]),
        InputRichBlockButtons(align="center", buttons=[
            RichMessageButton(text="←", style="link",
                              callback_data=f"{LIMITS_CALLBACK}back:{uid}:{token}"),
        ]),
    ], skip_entity_detection=True)


@router.callback_query(
    F.data.startswith(LIMITS_CALLBACK), F.message.chat.type.in_({"group", "supergroup"}),
)
async def group_profile_limits(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    """Handle a recipient-only purchase and retain the buyer-bound payment intent."""
    message = callback.message
    if not isinstance(message, Message) or not callback.data:
        await callback.answer("Карточка профиля больше недоступна.", show_alert=True)
        return

    parts = callback.data.split(":")
    if len(parts) not in (4, 5) or parts[:2] != ["gprofile", "limits"]:
        await callback.answer("Неверная кнопка.", show_alert=True)
        return
    _, _, action, raw_uid, *rest = parts
    if (not raw_uid.isdecimal() or action not in {"restore", "gift", "back", "pay"}
            or (action in {"restore", "gift"} and rest)
            or (action in {"back", "pay"} and len(rest) != 1)):
        await callback.answer("Некорректная операция.", show_alert=True)
        return

    uid = int(raw_uid)
    payer_id = callback.from_user.id
    if action == "restore" and payer_id != uid:
        await callback.answer("Восстановить свои лимиты можно только в своём профиле.", show_alert=True)
        return
    if action == "gift" and payer_id == uid:
        await callback.answer("Себе подарок отправить нельзя. Используй ♻️.", show_alert=True)
        return

    recipient = await db.get_user(uid)
    if not recipient or recipient.get("profile_private"):
        await callback.answer("Этот профиль недоступен.", show_alert=True)
        return
    payer = await db.get_user(payer_id)
    if not payer:
        payer = await register_telegram_user(db, callback.from_user)

    if action in {"restore", "gift"}:
        gift = action == "gift"
        price = await _limits_price(db, settings, payer, gift=gift)
        if price is None:
            await callback.answer("Сброс лимитов сейчас не продаётся в магазине.", show_alert=True)
            return
        token = await db.create_wallet_intent(
            payer_id, "reset_limits", price, target_id=uid,
            payload={"shop_quote": True, "gift": gift,
                     "restricted_threshold": settings.restricted_reputation_threshold},
        )
        try:
            with keep_in_chat(), bot_publication():
                confirmation = _limits_confirmation(payer, recipient, price, token, gift=gift)
                if gift:
                    await callback_reply(
                        callback, f"🎁 Отправить восстановление лимитов за {price} 🍪?",
                        rich=InputRichMessage(blocks=confirmation.blocks[:-2]),
                        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                            InlineKeyboardButton(text="Оплатить", callback_data=f"gprofile:limits:pay:{uid}:{token}"),
                            InlineKeyboardButton(text="Отмена", callback_data=f"gprofile:limits:back:{uid}:{token}"),
                        ]]),
                    )
                else:
                    await edit_group_profile_rich(message, confirmation)
        except (TelegramBadRequest, TelegramNotFound):
            await db.cancel_wallet_intent(payer_id, token)
            await callback.answer("Не удалось открыть подтверждение покупки.", show_alert=True)
            return
        await callback.answer()
        return

    token = rest[0]
    intent = await db.get_wallet_intent(payer_id, token)
    gift = payer_id != uid
    if (not intent or intent["item"] != "reset_limits"
            or int(intent["target_id"]) != uid
            or bool(intent["payload"].get("gift")) != gift):
        await callback.answer("Подтверждение устарело или принадлежит другому участнику.", show_alert=True)
        return

    requester = await db.get_ui_owner(message.chat.id, message.message_id) or uid
    if action == "back":
        await db.cancel_wallet_intent(payer_id, token)
        if gift:
            await close_panel(message, payer_id)
            await callback.answer("Покупка отменена.")
            return
        restored = await restore_group_profile_card(message, db, settings, recipient, requester)
        await callback.answer("" if restored else "Не удалось вернуть карточку.", show_alert=not restored)
        return

    price = await _limits_price(db, settings, payer, gift=gift)
    if price is None or int(intent["price"]) != price:
        await callback.answer("Цена изменилась. Открой покупку заново.", show_alert=True)
        return

    ok, error = await db.buy_item(
        payer_id, "reset_limits", price, target_id=uid, intent_id=token,
    )
    if not ok:
        await callback.answer(error, show_alert=True)
        return

    from community_bot.life import unlock
    from community_bot.notify import vitrine_consumed

    await unlock(db, payer_id, "shop_first")
    await vitrine_consumed(message.bot, db, "reset_limits")
    if gift:
        await close_panel(message, payer_id)
        await callback.answer("Подарок отправлен ✓")
        return
    fresh = await db.get_user(uid) or recipient
    edited = await restore_group_profile_card(message, db, settings, fresh, requester)
    result = "Лимиты восстановлены ✓"
    await callback.answer(result if edited else f"{result} Открой профиль заново.")



@router.callback_query(F.data.startswith("profile:"))
async def edit_profile(callback: CallbackQuery, state: FSMContext, db: Database) -> None:
    if not callback.data or not callback.message:
        return
    parts = callback.data.split(":")
    if len(parts) != 3:
        await callback.answer()
        return
    _, field, raw_user_id = parts
    user_id = int(raw_user_id)
    if callback.from_user.id != user_id:
        await callback.answer("Можно редактировать только свой профиль.", show_alert=True)
        return
    if field == "public":
        await db.set_profile_privacy(user_id, False)
        await callback.answer("Профиль снова открыт.")
        user = await db.get_user(user_id)
        if user and callback.message:
            try:
                await callback.message.edit_reply_markup(reply_markup=profile_keyboard(user_id, False))
            except TelegramBadRequest:
                pass
        return
    prompts = {
        "name": (ProfileEdit.name, "Введите имя (до 50 символов)."),
        "age": (ProfileEdit.birth_date, "Введите дату рождения в формате ДД.ММ.ГГГГ."),
        "bio": (ProfileEdit.bio, "Напишите описание профиля (до 280 символов). Это блок верификации."),
        "avatar": (ProfileEdit.avatar, "Отправьте фотографию для аватара."),
    }
    if field not in prompts:
        await callback.answer()
        return
    next_state, prompt = prompts[field]
    if field == "avatar" and await db.feature_enabled("profile_video") and await db.owns_video_avatar(user_id):
        prompt = "Отправьте новое фото или видео для аватара. Повторной оплаты нет."
    await state.set_state(next_state)
    await callback.answer()
    markup = flow_reply_keyboard() if callback.message.chat.type == "private" else None
    await callback.message.answer(prompt, reply_markup=markup)


@router.message(ProfileEdit.name)
async def edit_profile_name(message: Message, state: FSMContext, db: Database, settings: Settings) -> None:
    text = (message.text or "").strip()
    if not message.from_user or not 1 <= len(text) <= 50:
        await message.answer("Имя должно содержать от 1 до 50 символов.")
        return
    await db.update_profile(message.from_user.id, "profile_name", text)
    await state.clear()
    await message.answer("Имя обновлено.")
    if message.chat.type == "private":
        await restore_private_menu(message, db, settings)


@router.message(ProfileEdit.birth_date)
async def edit_profile_birth_date(message: Message, state: FSMContext, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    try:
        await db.update_profile(message.from_user.id, "birth_date", parse_birth_date(message.text or ""))
    except ValueError as error:
        await message.answer(str(error))
        return
    await state.clear()
    await message.answer("Дата рождения сохранена.")
    if message.chat.type == "private":
        await restore_private_menu(message, db, settings)


@router.message(ProfileEdit.bio)
async def edit_profile_bio(message: Message, state: FSMContext, db: Database, settings: Settings) -> None:
    text = (message.text or "").strip()
    if not message.from_user or not 1 <= len(text) <= 280:
        await message.answer("Описание — от 1 до 280 символов.")
        return
    await db.update_profile(message.from_user.id, "profile_bio", text)
    await state.clear()
    await message.answer("Описание сохранено.")
    if message.chat.type == "private":
        await restore_private_menu(message, db, settings)


@router.message(ProfileEdit.avatar)
async def edit_profile_avatar(message: Message, state: FSMContext, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    uid = message.from_user.id
    if message.video:
        if not await db.owns_video_avatar(uid):
            await message.answer("Чтобы поставить видео, один раз подключите видео-аватар в магазине.")
            return
        if message.video.file_size and message.video.file_size > 20 * 1024 * 1024:
            await message.answer("Нужно видео до 20 МБ.")
            return
        if not await db.replace_profile_avatar_file(uid, message.video.file_id, video=True):
            await message.answer("Видео-профили временно выключены.")
            return
    elif message.photo:
        await db.replace_profile_avatar_file(uid, message.photo[-1].file_id, video=False)
    else:
        await message.answer("Отправьте фото или видео, если видео-аватар уже подключён.")
        return
    await state.clear()
    await message.answer("Аватар обновлён.")
    if message.chat.type == "private":
        await restore_private_menu(message, db, settings)


@router.callback_query(F.data == "menu:verify")
async def menu_verify(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.message:
        return
    user = await register_telegram_user(db, callback.from_user)
    text = await render_profile(db, settings, user, compact=callback.message.chat.type == "private")
    await callback.answer()
    await send_profile_card(callback.message, user, settings, editable=True, text=text, replace=True, db=db)


@router.callback_query(F.data == "p:rules")
async def profile_rules(callback: CallbackQuery, db: Database) -> None:
    if not callback.message:
        return
    user = await register_telegram_user(db, callback.from_user)
    await callback.answer()
    await replace_block(
        callback.message,
        "profile",
        "Четыре поля профиля: имя, дата рождения, город и «О себе».\n"
        "Без 100% репутация не выше бронзы. Подробности — /commands.",
        parse_mode="HTML",
        reply_markup=compact_profile_keyboard(user),
    )


@router.callback_query(F.data == "p:warns")
async def profile_warns(callback: CallbackQuery, db: Database) -> None:
    if not callback.message:
        return
    user = await register_telegram_user(db, callback.from_user)
    rows = await db.list_user_warns(callback.from_user.id)
    active = max(0, int(user.get("warnings") or 0))
    rows = rows[:active]
    await callback.answer()
    parts = [format_warn_entry(row, index) for index, row in enumerate(rows, start=1)]
    cases = await case_history(db, callback.from_user.id)
    active_cases = sorted(active_warnings(list(cases.values()), time.time()), key=lambda case: -case.audit_id)
    if active_cases:
        code_rows = [f"Дело №{case.audit_id} · пункты {', '.join(case.codes)}" for case in active_cases[:10]]
        header = f"<b>По правилам Норы · {len(active_cases)}</b>"
        parts.append("\n".join([header, *code_rows]))
    body = "⚠️ <b>Варны</b>\n\n" + ("\n\n".join(parts) if parts else "Пока пусто — предупреждений нет.")
    markup = InlineKeyboardMarkup(
        inline_keyboard=[
            [ibtn("↩️ К профилю", "menu:profile"), close_btn("ui:close")],
        ]
    )
    await replace_block(callback.message, "profile", body, parse_mode="HTML", reply_markup=markup)
