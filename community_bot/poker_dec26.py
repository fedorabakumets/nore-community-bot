"""Publish the 1000-cookie campaign once and open private submission from its Rich post."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from aiogram.exceptions import (
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramServerError,
)
from aiogram.types import (
    CallbackQuery,
    EphemeralMessageParameters,
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputMediaPhoto,
    InputRichBlockButtons,
    InputRichBlockDetails,
    InputRichBlockParagraph,
    InputRichBlockPhoto,
    InputRichBlockSectionHeading,
    InputRichMessage,
    Message,
    RichMessageButton,
    RichTextBold,
    RichTextCustomEmoji,
)
from aiohttp import web

from community_bot.database import utcnow
from community_bot.ephemeral import keep_in_chat
from community_bot.group_message_close import without_group_close
from community_bot.profile_fields import profile_age
from community_bot.recipient_errors import expire_error
from community_bot.reply_rich import bot_publication
from community_bot.story_reward_announcement import APP, _publication_source
from community_bot.updates_feed import is_production

logger = logging.getLogger(__name__)
POST_KEY = "poker_dec26:channel"
EMOJI_PACK = "nora_emoji"
EMOJI_STATE = POST_KEY + ":emoji"
OPEN = "poker2612:open"
PAY = "poker2612:pay:"
ENTRY_COST = 1000
EVENT_DAY = "2026-12-26"
COVER = Path(__file__).resolve().parents[1] / "assets/stories/poker-dec26.jpg"
refresh_lock = asyncio.Lock()


def registration_open():
    return datetime.now(ZoneInfo("Europe/Moscow")).date().isoformat() <= EVENT_DAY


def meeting_announcement():
    if not registration_open():
        return None
    return {"title": "Покерный турнир Норы", "date": EVENT_DAY, "price": ENTRY_COST}


async def post_emojis(bot):
    try:
        pack = await bot.get_sticker_set(EMOJI_PACK)
    except (TelegramBadRequest, TelegramForbiddenError, TelegramNetworkError, TelegramRetryAfter, TelegramServerError):
        return None
    if pack.sticker_type != "custom_emoji" or pack.name.lower() != EMOJI_PACK:
        return None
    by_symbol = {}
    for sticker in pack.stickers:
        if sticker.emoji and sticker.custom_emoji_id:
            by_symbol.setdefault(sticker.emoji.replace("\ufe0f", ""), {})[sticker.custom_emoji_id] = sticker.emoji
    logos = by_symbol.get("🔴", {})
    cookies = by_symbol.get("🍪", {})
    if len(logos) != 1 or len(cookies) != 1:
        logger.info("Nora emoji pack did not identify one logo and one cookie")
        return None
    return tuple(
        RichTextCustomEmoji(custom_emoji_id=emoji_id, alternative_text=alt)
        for emoji_id, alt in (next(iter(logos.items())), next(iter(cookies.items())))
    )


def post_content(count, emojis=None):
    def branded(text):
        if not emojis or "🍪" not in text:
            return text
        result = []
        for index, part in enumerate(text.split("🍪")):
            if index:
                result.append(emojis[1])
            if part:
                result.append(part)
        return result

    title = [emojis[0], " НОРА | ПОКЕР"] if emojis else "НОРА | ПОКЕР"
    paragraph = InputRichBlockParagraph
    return InputRichMessage(
        blocks=[
            InputRichBlockSectionHeading(text=title, size=1),
            paragraph(
                text=[
                    "ПОСЛЕДНЯЯ СУББОТА ",
                    RichTextBold(text="2026 ГОДА"),
                    "\nПОКЕРНЫЙ ТУРНИР В ",
                    RichTextBold(text="НОРЕ"),
                    "\nОНЛАЙН И ",
                    RichTextBold(text="ОФФЛАЙН"),
                    "\nВХОД — ",
                    RichTextBold(text=branded("1.000 🍪\n26.12.26")),
                ]
            ),
            InputRichBlockPhoto(photo=InputMediaPhoto(media=FSInputFile(COVER))),
            InputRichBlockButtons(
                align="center",
                buttons=[RichMessageButton(text=f"ЗАРЕГИСТРИРОВАТЬСЯ ({count})", style="success", callback_data=OPEN)],
            ),
            InputRichBlockDetails(
                summary="Подробнее",
                blocks=[
                    paragraph(
                        text=(
                            "Встречаемся за одним столом 26 декабря. Можно прийти лично или играть онлайн. "
                            "Время, адрес и ссылку на трансляцию объявим в канале."
                        )
                    ),
                    paragraph(
                        text=branded(
                            "Вход — 1 000 🍪. После подтверждения за тобой закрепляется место и стартовый стек "
                            "в 1 000 турнирных фишек. У всех равный старт. Докупок и повторных входов нет."
                        )
                    ),
                    paragraph(
                        text=branded(
                            "Из каждого взноса 900 🍪 идут в призовой фонд, 100 🍪 — организатору за "
                            "проведение. Первое место забирает 60% фонда, второе — 30%, третье — 10%. Если "
                            "игроков меньше трёх или турнир отменится, вернём взносы целиком."
                        )
                    ),
                    paragraph(
                        text=(
                            "Играем в техасский холдем. Дилер ведёт раздачи и разбирает спорные руки. Один "
                            "человек — одно место. За сговор, подсказки во время раздачи или второй аккаунт "
                            "организатор может снять игрока с турнира после проверки."
                        )
                    ),
                    paragraph(
                        text=(
                            "Чемпиону — оформление профиля «Чемпион покера Норы» и секретный бонус. Призы и "
                            "комиссия начисляются в печеньках Норы."
                        )
                    ),
                ],
            ),
        ],
        skip_entity_detection=True,
    )


def keyboard():
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="НОРА", url=APP)]])


async def register(db, uid):
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        if await (await conn.execute("SELECT 1 FROM poker_dec26_entries WHERE user_id=?", (uid,))).fetchone():
            return "Ты уже в списке. Повторного списания нет."
        if await (await conn.execute(
            "SELECT 1 FROM bot_state WHERE key='poker_dec26:started' AND value='1'"
        )).fetchone():
            return "Регистрация уже закрыта"
        user = await (await conn.execute("SELECT birth_date,age FROM users WHERE user_id=?", (uid,))).fetchone()
        if (profile_age(dict(user) if user else {}) or 0) < 18:
            return "Турнирный покер доступен с 18 лет"
        now = utcnow()
        debit = await conn.execute(
            "UPDATE users SET cookies=cookies-?, updated_at=? WHERE user_id=? AND cookies>=?",
            (ENTRY_COST, now, uid, ENTRY_COST),
        )
        if not debit.rowcount:
            return "Для записи нужно 1 000 🍪 на балансе Норы."
        await conn.execute("INSERT INTO poker_dec26_entries VALUES (?,1000,?)", (uid, now))
        await conn.execute(
            "INSERT INTO transactions(user_id,amount,kind,details,created_at) "
            "VALUES (?,?,'poker_entry','2026-12-26',?)",
            (uid, -ENTRY_COST, now),
        )
        await conn.commit()
        return "Ты в списке! Списали 1 000 🍪. Твой стартовый стек — 1 000 фишек."


async def miniapp_status(db, uid):
    row = await db.fetchone(
        """SELECT
               (SELECT count(*) FROM poker_dec26_entries) AS participants,
               EXISTS(SELECT 1 FROM poker_dec26_entries WHERE user_id=?) AS enrolled,
               (SELECT cookies FROM users WHERE user_id=?) AS balance,
               EXISTS(SELECT 1 FROM bot_state WHERE key='poker_dec26:started' AND value='1') AS started""",
        (uid, uid),
    )
    return {
        "participants": row["participants"],
        "enrolled": bool(row["enrolled"]),
        "balance": row["balance"] or 0,
        "price": ENTRY_COST,
        "open": registration_open() and not row["started"],
    }


async def miniapp_tournament(request):
    db, uid = request.app["db"], request["actor"]["id"]
    from community_bot.poker_tournament import event_day

    headers = {"Cache-Control": "no-store"}
    controls = {"organizer": request.app["settings"].is_owner(uid), "table_day": event_day()}
    if request.method == "POST":
        body = await request.json()
        if not isinstance(body, dict) or body.get("confirm") is not True:
            return web.json_response({"error": "Подтверди запись на турнир"}, status=400, headers=headers)
        if not registration_open():
            return web.json_response({"error": "Запись закрыта"}, status=409, headers=headers)
        message = await register(db, uid)
        state = await miniapp_status(db, uid)
        if not state["enrolled"]:
            return web.json_response({"error": message}, status=409, headers=headers)
        source = await db.get_bot_state(POST_KEY)
        bot = request.app.get("bot")
        if bot is not None and source and ":" in source:
            try:
                await refresh(db, bot, source)
            except (TelegramBadRequest, TelegramForbiddenError, TelegramNetworkError,
                    TelegramRetryAfter, TelegramServerError):
                logger.warning("Tournament enrollment saved; Telegram counter refresh did not complete")
        return web.json_response({**state, **controls}, headers=headers)
    return web.json_response({**await miniapp_status(db, uid), **controls}, headers=headers)


async def refresh(db, bot, source):
    async with refresh_lock:
        row = await db.fetchone("SELECT count(*) AS n FROM poker_dec26_entries")
        count = row["n"]
        emojis = await post_emojis(bot)
        last_count = await db.get_bot_state(POST_KEY + ":count")
        last_emoji = await db.get_bot_state(EMOJI_STATE)
        emoji_version = ":".join(emoji.custom_emoji_id for emoji in emojis) if emojis else ""
        if str(count) == last_count and (not emoji_version or emoji_version == last_emoji):
            return
        chat, mid = map(int, source.split(":"))

        async def edit(emojis_for_post):
            try:
                with keep_in_chat(), without_group_close(), bot_publication():
                    await bot.edit_message_text(
                        chat_id=chat, message_id=mid, rich_message=post_content(count, emojis_for_post),
                        reply_markup=keyboard(),
                    )
            except TelegramBadRequest as exc:
                if "not modified" not in exc.message.lower():
                    raise

        try:
            await edit(emojis)
        except TelegramBadRequest:
            if not emojis:
                raise
            logger.warning("Branded post edit rejected; keeping the existing registration counter behavior")
            if str(count) == last_count:
                return
            await edit(None)
            emoji_version = ""
        await db.set_bot_state(POST_KEY + ":count", str(count))
        await db.set_bot_state(EMOJI_STATE, emoji_version)
        if emoji_version:
            logger.info("Nora Rich post emoji confirmed: message_id=%s", mid)


async def handle(callback: CallbackQuery, db, settings):
    source = await db.get_bot_state(POST_KEY)
    message = callback.message
    uid = callback.from_user.id
    if not isinstance(message, Message) or not source or ":" not in source or not registration_open():
        await callback.answer("Запись закрыта.", show_alert=True)
        return
    if callback.data == OPEN:
        if _publication_source(message, settings.community_chat_id) != source:
            await callback.answer("Открой пост в канале Норы.", show_alert=True)
            return
        with without_group_close(), bot_publication():
            sent = await callback.bot.send_rich_message(
                chat_id=message.chat.id,
                rich_message=InputRichMessage(
                    blocks=[
                        InputRichBlockParagraph(
                            text=(
                                "Записаться на турнир? С баланса Норы спишется 1 000 🍪. Твой стартовый стек — 1 "
                                "000 фишек."
                            )
                        ),
                        InputRichBlockButtons(
                            buttons=[
                                RichMessageButton(
                                    text="Подтвердить за 1 000 🍪", style="success", callback_data=PAY + str(uid)
                                )
                            ]
                        ),
                    ]
                ),
                ephemeral_message_parameters=EphemeralMessageParameters(
                    receiver_user_id=uid, callback_query_id=callback.id
                ),
            )
            expire_error(callback.bot, sent, uid)
        await callback.answer()
    elif callback.data == PAY + str(uid) and message.chat.id in {int(source.split(":")[0]), settings.community_chat_id}:
        result = await register(db, uid)
        try:
            await callback.answer(result, show_alert=True)
        finally:
            await refresh(db, callback.bot, source)
    else:
        await callback.answer("Открой регистрацию со своего аккаунта.", show_alert=True)


async def _claim_send(db) -> bool:
    async with db.connect() as conn:
        changed = await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES (?, 'sending') ON CONFLICT(key) DO NOTHING",
            (POST_KEY,),
        )
        await conn.commit()
        return changed.rowcount == 1


async def run(db, settings, bot) -> None:
    if not is_production() or not settings.community_chat_id:
        return
    try:
        await db.execute("""CREATE TABLE IF NOT EXISTS poker_dec26_entries (
            user_id INTEGER PRIMARY KEY, stack INTEGER NOT NULL, paid_at TEXT NOT NULL
        )""")
        if not registration_open():
            return
        existing = await db.get_bot_state(POST_KEY)
        if existing:
            if existing != "sending":
                await refresh(db, bot, existing)
            return
        discussion = await bot.get_chat(settings.community_chat_id)
        if discussion.type != "supergroup" or not discussion.linked_chat_id:
            logger.error("Poker December announcement requires a linked channel")
            return
        chat = await bot.get_chat(discussion.linked_chat_id)
        if chat.type != "channel" or chat.linked_chat_id != discussion.id:
            logger.error("Poker December announcement channel is not linked to the community discussion")
            return
        rich = post_content(0)
        markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="НОРА", url=APP)]])
        for attempt in range(2):
            if not await _claim_send(db):
                return
            try:
                with keep_in_chat(), without_group_close(), bot_publication():
                    message = await bot.send_rich_message(chat.id, rich_message=rich, reply_markup=markup)
            except (TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter) as error:
                # A definite rejection did not create a post. Uncertain sends keep the marker.
                await db.execute("DELETE FROM bot_state WHERE key=? AND value='sending'", (POST_KEY,))
                if attempt == 0 and isinstance(error, TelegramRetryAfter) and error.retry_after <= 30:
                    await asyncio.sleep(error.retry_after)
                    continue
                raise
            published = f"{chat.id}:{message.message_id}"
            await db.set_bot_state(POST_KEY, published)
            logger.info(
                "Poker December Rich post sent in linked channel: chat_id=%s message_id=%s", chat.id, message.message_id
            )
            return
    except Exception:
        logger.exception("Poker December announcement not confirmed")
