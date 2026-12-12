"""Telegram game invitations and their recipient-bound Mini App entry point."""
from __future__ import annotations

import asyncio
import logging
import re
import secrets
import time

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramNotFound
from aiogram.types import (
    CallbackQuery,
    EphemeralMessageParameters,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputRichBlockButtons,
    InputRichBlockParagraph,
    InputRichBlockSectionHeading,
    InputRichMessage,
    Message,
    RichBlockButtons,
    RichMessageButton,
    RichTextBold,
    RichTextTextMention,
    User,
)
from aiohttp import web

from community_bot.access import miniapp_allowed
from community_bot.ephemeral import keep_in_chat
from community_bot.game_lobby_posts import remember
from community_bot.group_message_close import group_message_actors, without_group_close
from community_bot.helpers import display_name, user_link
from community_bot.private_rich import standalone_rich_message
from community_bot.reply_rich import bot_publication

router = Router(name="game_invitations")
logger = logging.getLogger(__name__)
_GAME_NAMES = {
    "mafia": "«Мафию»", "sea": "«Морской бой»", "durak": "«Дурака»",
    "barricade": "«Баррикаду»", "poker": "«Покер»", "chess": "шахматы",
}
FRIEND_ENTRY = 5
_DISMISS = "game-invite:close:"
_DELIVERY_ERRORS = (TelegramAPIError, OSError, TimeoutError)


def _mention(user):
    name = display_name(user, "Участник")
    label = f"@{user['username']}" if user.get("username") else name
    return RichTextTextMention(
        text=label, user=User(id=user["user_id"], first_name=name, is_bot=False),
    )


async def _send(bot, chat_id, sender, recipient, line, url, dismiss):
    ephemeral = chat_id != recipient.user.id
    text = [sender, line]
    options = {"ephemeral_message_parameters": EphemeralMessageParameters(
        receiver_user_id=recipient.user.id,
    )} if ephemeral else {}
    buttons = [
        RichMessageButton(text="❌", style="danger", callback_data=dismiss),
        RichMessageButton(text="✅", style="success", url=url),
    ]
    with standalone_rich_message(), bot_publication(), keep_in_chat(), without_group_close():
        try:
            return await bot.send_rich_message(
                chat_id,
                rich_message=InputRichMessage(
                    blocks=[
                        InputRichBlockParagraph(text=text),
                        InputRichBlockButtons(align="center", buttons=buttons),
                    ],
                    skip_entity_detection=True,
                ),
                **options,
            )
        except (TelegramBadRequest, TelegramNotFound):
            plain = "".join(part if isinstance(part, str) else user_link(part.user.id, part.text) for part in text)
            return await bot.send_message(
                chat_id, plain, parse_mode="HTML",
                reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                    InlineKeyboardButton(**button.model_dump(exclude_none=True)) for button in buttons
                ]]),
                **options,
            )


async def deliver_game_invitation(
    bot, db, settings, game, room_id, sender_id, recipient_id, inbox_id, *, private_only=False, entry_id=None,
):
    """Deliver to the recipient only; the community copy is natively ephemeral."""
    if bot is None:
        return
    try:
        username = (await bot.me()).username
    except _DELIVERY_ERRORS as error:
        logger.warning("Game invitation kept in Nora inbox: %s", type(error).__name__)
        return
    if not username:
        return
    sender = _mention(await db.get_user(sender_id))
    recipient = _mention(await db.get_user(recipient_id))
    url = f"https://t.me/{username}?startapp=nora_inv_{game}_{recipient_id}_{entry_id or room_id}"
    dismiss = f"{_DISMISS}{recipient_id}:{inbox_id}"
    line = f" приглашает сыграть в {_GAME_NAMES[game]}!"

    async def deliver(chat_id):
        sent_since = time.time()
        try:
            with group_message_actors(sender_id, recipient_id):
                sent = await _send(bot, chat_id, sender, recipient, line, url, dismiss)
            # Native ephemeral IDs can be reused; do not put them in the ordinary lobby cleanup queue.
            if chat_id == recipient_id:
                await remember(db, game, room_id, chat_id, sent, recipient=recipient_id, sent_since=sent_since)
        except _DELIVERY_ERRORS as error:
            logger.warning("Game invitation delivery failed: %s", type(error).__name__)
            return
        if chat_id == recipient_id:
            await db.notify_mark_delivered(inbox_id)

    # Even private friend lobbies may appear in the group, but only to their recipient.
    if settings.community_chat_id:
        await asyncio.gather(deliver(recipient_id), deliver(settings.community_chat_id))
    else:
        await deliver(recipient_id)


@router.callback_query(F.data.startswith(_DISMISS))
async def close_game_invitation(callback: CallbackQuery, settings):
    message, data, uid = callback.message, callback.data, callback.from_user.id
    if not data.startswith(f"{_DISMISS}{uid}:"):
        await callback.answer("Приглашение адресовано другому игроку.", show_alert=True)
        return
    if not isinstance(message, Message) or message.chat.id not in {uid, settings.community_chat_id}:
        await callback.answer("Сообщение уже недоступно.", show_alert=True)
        return
    if message.rich_message:
        rows = [block.buttons for block in message.rich_message.blocks if isinstance(block, RichBlockButtons)]
    else:
        rows = message.reply_markup.inline_keyboard if message.reply_markup else []
    if not any(button.callback_data == data for row in rows for button in row):
        await callback.answer("Сообщение уже недоступно.", show_alert=True)
        return
    try:
        if message.ephemeral_message_id is not None:
            if not message.receiver_user or message.receiver_user.id != uid:
                await callback.answer("Приглашение адресовано другому игроку.", show_alert=True)
                return
            await callback.bot.delete_ephemeral_message(
                chat_id=message.chat.id, receiver_user_id=uid,
                ephemeral_message_id=message.ephemeral_message_id,
            )
        else:
            await message.delete()
    except TelegramAPIError:
        await callback.answer("Telegram не смог удалить сообщение.", show_alert=True)
        return
    await callback.answer()


async def announce_quick_lobby(bot, db, settings, game, rid, uid, stake):
    if not bot or not settings.community_chat_id:
        return
    if not await db.fetchone("SELECT 1 FROM durak_rooms WHERE id=? AND status='waiting' AND deadline>?",
                             (rid, time.time())):
        return
    await send_lobby_post(bot, db, settings.community_chat_id, game, rid, uid, stake,
                          1, 2, f"nora_q_{game}_{rid}", quick=True)


async def send_lobby_post(bot, db, chat_id, game, rid, uid, stake, players, capacity, startapp, *, quick=False):
    title = "🃏 Дурак" if game == "durak" else "🪵 Баррикада"
    stake_text = f"{stake:,}".replace(",", " ") + " 🍪"
    line = " открыл лобби для быстрой игры." if quick else " приглашает сыграть в «Дурака»!"
    seats = f" · {players} из {capacity} игроков"
    sent_since = time.time()
    try:
        async with asyncio.timeout(6):
            username = (await bot.me()).username
            if not username:
                return False
            host = _mention(await db.get_user(uid))
            url = f"https://t.me/{username}?startapp={startapp}"
            button = RichMessageButton(text="Присоединиться", style="success", url=url)
            with standalone_rich_message(), bot_publication(), keep_in_chat(), group_message_actors(uid):
                try:
                    sent = await bot.send_rich_message(chat_id, rich_message=InputRichMessage(
                        blocks=[
                            InputRichBlockSectionHeading(text=title, size=2),
                            InputRichBlockParagraph(text=[host, line]),
                            InputRichBlockParagraph(
                                text=["Ставка ", RichTextBold(text=stake_text), seats],
                            ),
                            InputRichBlockButtons(align="center", buttons=[button]),
                        ],
                        skip_entity_detection=True,
                    ))
                except (TelegramBadRequest, TelegramNotFound):
                    sent = await bot.send_message(
                        chat_id,
                        f"<b>{title}</b>\n{user_link(uid, host.text)}{line}\nСтавка <b>{stake_text}</b>{seats}",
                        parse_mode="HTML",
                        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                            InlineKeyboardButton(text=button.text, style=button.style, url=url),
                        ]]),
                    )
        await remember(db, game, rid, chat_id, sent, announcement=True, sent_since=sent_since)
    except _DELIVERY_ERRORS as error:
        logger.warning("Lobby announcement failed: %s", type(error).__name__)
        return False
    return True


async def quick_preview(request):
    from community_bot import durak_rooms as rooms
    from community_bot.durak_api import SUMMARY, _summary

    game, rid = request.match_info["game"], request.match_info["rid"]
    uid, db = request["actor"]["id"], request.app["db"]
    async with db.connect() as conn:
        await conn.execute("BEGIN")
        row = await rooms.one(conn, SUMMARY + f"""
            WHERE r.id=? AND {rooms.GAME_KIND}=? AND json_extract(r.config,'$.quick')=1
              AND r.status='waiting' AND r.deadline>?
        """, (rid, game, time.time()))
        if not row or await rooms._blocked(conn, rid, uid):
            raise ValueError("Лобби закрыто или соперник уже нашёлся")
        return web.json_response(_summary(row))


async def open_invitation(request):
    from community_bot import durak_rooms as durak
    from community_bot import mafia_api, poker_api, sea_api

    body = await request.json()
    if not isinstance(body, dict):
        raise ValueError("Ссылка на приглашение устарела")
    game, rid, recipient = body.get("game"), body.get("room_id"), body.get("recipient")
    uid, db, settings = request["actor"]["id"], request.app["db"], request.app["settings"]
    if type(recipient) is not int or uid != recipient:
        return web.json_response({"error": "Приглашение адресовано другому игроку"}, status=403)
    if game == "chess":
        room_pattern = r"[a-f0-9]{24}"
    elif game == "poker":
        room_pattern = r"[A-HJ-NP-Z2-9]{8}"
    else:
        room_pattern = r"[a-f0-9]{16}" if game in ("durak", "barricade") else r"[A-Za-z0-9_-]{22}"
    if not isinstance(game, str) or game not in _GAME_NAMES or not isinstance(rid, str) or not re.fullmatch(
        room_pattern, rid,
    ):
        raise ValueError("Ссылка на приглашение устарела")
    if not await miniapp_allowed(db, settings, uid):
        return web.json_response({"error": "Миниапка доступна участникам Норы"}, status=403)

    if game == "chess":
        from community_bot.chess_invites import resolve

        if code := await resolve(db, uid, rid):
            return web.json_response({"room_id": code})
        return web.json_response({"error": "Приглашение больше не действует"}, status=409)
    if game in ("durak", "barricade"):
        async with db.connect() as conn:
            await conn.execute("BEGIN")
            room = await durak._room(conn, rid, game)
            own = await durak.one(conn, "SELECT 1 FROM durak_members WHERE room=? AND uid=? AND active=1", (rid, uid))
            if not own and (room["status"] != "waiting" or room["deadline"] <= time.time()
                            or not await durak._invited(conn, rid, uid)
                            or await durak._blocked(conn, rid, uid)):
                raise ValueError("Приглашение больше не действует")
    elif game == "poker":
        async with db.connect() as conn:
            await conn.execute("BEGIN")
            if not await poker_api.valid_friend_invite(conn, rid, uid):
                raise ValueError("Приглашение больше не действует")
    else:
        api = mafia_api if game == "mafia" else sea_api
        table = "mini_mafia_members" if game == "mafia" else "mini_sea_members"
        member_query = f"SELECT 1 FROM {table} WHERE room_id=? AND user_id=? AND active=1"
        if not await db.fetchone(member_query, (rid, uid)):
            try:
                await api.apply_action(db, settings, uid, {
                    "action": "respond", "room_id": rid, "accept": True, "request_id": secrets.token_hex(16),
                })
            except api.Conflict as error:
                # Both Telegram copies can be opened before either request finishes.
                if not await db.fetchone(member_query, (rid, uid)):
                    return web.json_response({"error": str(error)}, status=409)
    return web.json_response({"room_id": rid})
