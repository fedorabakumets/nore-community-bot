"""Compact, actionable profile cards shared in Telegram groups."""

from __future__ import annotations

from asyncio import Lock
from collections import OrderedDict
from html import escape
from math import ceil
from time import monotonic
from typing import Any
from weakref import WeakValueDictionary

from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramNotFound
from aiogram.types import (
    EphemeralMessageParameters,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputMediaPhoto,
    InputMediaVideo,
    InputRichBlockButtons,
    InputRichBlockDetails,
    InputRichBlockParagraph,
    InputRichBlockPhoto,
    InputRichBlockSectionHeading,
    InputRichBlockTable,
    InputRichBlockVideo,
    InputRichMessage,
    Message,
    RichBlockTableCell,
    RichMessageButton,
    RichTextBold,
    RichTextButton,
    RichTextItalic,
)

from community_bot import friends_api, social_likes
from community_bot.config import Settings
from community_bot.database import Database
from community_bot.domain import reputation_tier
from community_bot.ephemeral import keep_in_chat
from community_bot.helpers import role_title
from community_bot.keyboards import ibtn
from community_bot.media_cache import profile_photo_input
from community_bot.music_library import open_button, profile_music_button
from community_bot.private_rich import _reusable
from community_bot.profile_fields import PROFILE_LINKS, profile_age
from community_bot.profile_limits import profile_limits
from community_bot.profile_track import audio_block, get_track
from community_bot.profile_visibility import FIELDS, public_fields
from community_bot.recipient_errors import dismiss_button, send_error
from community_bot.reply_rich import bot_publication
from community_bot.social_profiles import presence_map
from community_bot.ui_owner import bind_ui_owner

PROFILE_COOLDOWN = 15
STAT_LABELS = {"cookies": "🍪 Печеньки", "reputation": "Репутация"}
FRIEND_PREFIX = "gprofile:friend:"
LIKE_PREFIX = "gprofile:like:"
_EDIT_LOCKS: WeakValueDictionary[tuple[int, int], Lock] = WeakValueDictionary()


def _stats(user, settings, fields):
    values = {}
    if "cookies" in fields:
        values["cookies"] = f'{int(user["cookies"]):,}'.replace(",", "\u202f")
    if "reputation" in fields:
        score = int(user["reputation"])
        tier = reputation_tier(score, settings.restricted_reputation_threshold)
        values["reputation"] = f"{score}/100 · {tier.label}"
    return values


def _table(stats):
    return InputRichBlockTable(
        cells=[
            [RichBlockTableCell(text=STAT_LABELS[field], align="center", valign="middle", is_header=True)
             for field in stats],
            [RichBlockTableCell(text=RichTextBold(text=value), align="center", valign="middle")
             for value in stats.values()],
        ],
        is_bordered=True,
        is_striped=True,
        is_compact=True,
    )


def _claim_profile_request(bot, requester_id: int) -> int:
    recent = getattr(bot, "_nora_profile_requests", None)
    if recent is None:
        recent = bot._nora_profile_requests = OrderedDict()
    now = monotonic()
    while recent and next(iter(recent.values())) <= now:
        recent.popitem(last=False)
    if requester_id in recent:
        return ceil(recent[requester_id] - now)
    recent[requester_id] = now + PROFILE_COOLDOWN
    return 0


async def _limits_detail(db, settings, user):
    """Collapsed, two-column live counters with a compact shop action."""
    uid = int(user["user_id"])
    values = await profile_limits(db, settings, user)
    table = InputRichBlockTable(
        cells=[
            [RichBlockTableCell(text=f"{icon} {value}", align="center", valign="middle")
             for icon, value in values[index:index + 2]]
            for index in range(0, len(values), 2)
        ],
        is_compact=True,
        is_bordered=False,
    )
    return InputRichBlockDetails(
        summary="Лимиты",
        blocks=[
            table,
            InputRichBlockButtons(align="center", buttons=[
                RichMessageButton(text="♻️ Восстановить", style="link",
                                  callback_data=f"gprofile:limits:restore:{uid}"),
                RichMessageButton(text="🎁 Подарить", style="link",
                                  callback_data=f"gprofile:limits:gift:{uid}"),
            ]),
        ],
    )


async def _friend_icon(db, requester_id, target_id):
    return "🫂" if await friends_api.accepted(db, requester_id, target_id) else "👤"


async def _avatar(db, user):
    if not (file_id := user.get("avatar_file_id")):
        return None
    if user.get("avatar_media_type") == "video":
        return InputRichBlockVideo(video=InputMediaVideo(media=file_id))
    if photo := await profile_photo_input(db, file_id):
        return InputRichBlockPhoto(photo=InputMediaPhoto(media=photo))
    return None


async def group_profile_body(
    db: Database, settings: Settings, user: dict[str, Any], requester_id: int,
    bot, *, fields=frozenset(FIELDS), recipient_only: bool = False, show_username: bool = True,
):
    uid = int(user["user_id"])
    name = str(user.get("profile_name") or user.get("telegram_name") or "")
    name = (" ".join(name.split()) or f"Участник {uid}")[:100]
    role = await role_title(db, user["role"])
    age = profile_age(user) if "age" in fields else None
    city = user.get("city") if "city" in fields else None
    presence = ""
    if user.get("profile_private") and "presence" in fields and not recipient_only:
        online = (await presence_map(db, [uid]))[uid]["online"]
        presence = "🟢 В сети в Норе" if online else "Не в сети в Норе"
    handle = f"@{user['username']}" if show_username and user.get("username") else ""
    subtitle = " · ".join(filter(None, (
        role, handle, f"Возраст: {age}" if age else "",
        f"📍 {city}" if city else "", presence,
    )))

    close_data = dismiss_button(uid).callback_data if recipient_only else "ui:close"
    commands = [ibtn("❌", close_data, "danger")]
    try:
        username = (await bot.me()).username
    except TelegramAPIError:
        username = None
    if username:
        commands.append(InlineKeyboardButton(
            text="📱", url=f"https://t.me/{username}?startapp=nora_profile_{uid}", style="primary",
        ))
    votes = []
    if not recipient_only:
        commands.append(ibtn(await _friend_icon(db, requester_id, uid), f"{FRIEND_PREFIX}{uid}", "success"))
        votes = [ibtn("👍", f"profile_action:rep_up:{uid}"), ibtn("👎", f"profile_action:rep_down:{uid}")]

    bio = str(user.get("profile_bio") or "").strip() if "bio" in fields else ""
    details = [InputRichBlockDetails(summary="О себе", blocks=[InputRichBlockParagraph(text=bio)])] if bio else []
    track = await get_track(db, uid) if "track" in fields else None
    links = []
    if not recipient_only:
        like = f"❤️ {await social_likes.count(db, uid)}" if "avatar" in fields else "❤️"
        links.append(RichMessageButton(text=like, style="link", callback_data=f"{LIKE_PREFIX}{uid}"))
    if "library" in fields and (requester_id == uid or user.get("profile_private")):
        links.append(open_button(uid))
    if not recipient_only and requester_id != uid and (music := profile_music_button(track, uid, requester_id)):
        links.append(music)
    for platform, link in PROFILE_LINKS.items():
        if link.visibility not in fields:
            continue
        if url := user.get(link.field):
            links.append(RichMessageButton(text=link.label, style="link", url=str(url)))
        elif requester_id == uid or not user.get("profile_private"):
            links.append(RichMessageButton(text=link.label, style="link", callback_data=f"gprofile:{platform}:{uid}"))

    summary = [RichTextItalic(text=subtitle)] if subtitle else []
    for button in links:
        if summary:
            summary.append("\n" if len(summary) == 1 and subtitle else "  ")
        summary.append(RichTextButton(button=button))
    stats = _stats(user, settings, fields)
    limits = await _limits_detail(db, settings, user) if not user.get("profile_private") else None
    body = [
        *([_button_row(votes)] if votes else []),
        InputRichBlockSectionHeading(text=name, size=2),
        *([InputRichBlockParagraph(text=summary)] if summary else []),
        *details,
        *([_table(stats)] if stats else []),
        *([limits] if limits else []),
        _button_row(commands),
    ]
    avatar = await _avatar(db, user) if "avatar" in fields else None
    return body, avatar, track, name, subtitle, details, links, votes, commands


def _button_row(buttons):
    return InputRichBlockButtons(align="center", buttons=[
        RichMessageButton(**button.model_dump(exclude_none=True)) for button in buttons
    ])


def _fallback_limits_body(body):
    """Fallback for Telegram clients that reject interactive blocks inside Details."""
    result = []
    for block in body:
        if isinstance(block, InputRichBlockDetails) and block.summary == "Лимиты":
            table, action = block.blocks
            text = "\n".join("  │  ".join(cell.text for cell in row) for row in table.cells)
            result.extend([
                InputRichBlockDetails(summary="Лимиты", blocks=[InputRichBlockParagraph(text=text)]),
                action,
            ])
        else:
            result.append(block)
    return result


def _rich_variants(body, avatar, track):
    fallback = _fallback_limits_body(body)
    variants = [body] if fallback == body else [body, fallback]
    audio = audio_block(track) if track else None
    for variant in variants:
        if audio is not None:
            with_audio = [*variant[:3], audio, *variant[3:]]
            if avatar is not None:
                yield [avatar, *with_audio]
            yield with_audio
        if avatar is not None:
            yield [avatar, *variant]
        yield variant


async def send_group_profile(
    message: Message,
    db: Database,
    settings: Settings,
    user: dict[str, Any],
    requester_id: int,
    *,
    show_username: bool = True,
) -> Message | None:
    bot = message.bot
    thread = message.message_thread_id if message.is_topic_message else None
    if wait := _claim_profile_request(bot, requester_id):
        unit = "секунду" if wait == 1 else "секунды" if wait in {2, 3, 4} else "секунд"
        return await send_error(
            bot, message.chat.id, requester_id, f"⏳ Попробуй открыть профиль через {wait} {unit}.",
            message_thread_id=thread, deduplicate=False, dismissible=True,
        )

    uid = int(user["user_id"])
    recipient_only = uid == requester_id
    fields = frozenset(FIELDS) if recipient_only else await public_fields(db, user)
    if not fields:
        return await send_error(
            bot, message.chat.id, requester_id, "🔒 Этот профиль скрыт.", message_thread_id=thread,
        )

    options = {"message_thread_id": thread}
    if recipient_only:
        options["ephemeral_message_parameters"] = EphemeralMessageParameters(receiver_user_id=uid)
        if message.ephemeral_message_id is not None and message.from_user and message.from_user.id == uid:
            options["reply_parameters"] = message.as_reply_parameters()
    body, avatar, track, name, subtitle, details, links, votes, commands = await group_profile_body(
        db, settings, user, requester_id, bot, fields=fields,
        recipient_only=recipient_only, show_username=show_username,
    )
    sent = None
    audio_inline = False
    for blocks in _rich_variants(body, avatar, track):
        try:
            sent = await bot.send_rich_message(
                message.chat.id, rich_message=InputRichMessage(blocks=blocks, skip_entity_detection=True), **options,
            )
            audio_inline = any(block.type == "audio" for block in blocks)
            break
        except (TelegramBadRequest, TelegramNotFound):
            continue
    if sent is None:
        text = f"<b>{escape(name)}</b>\n{escape(subtitle)}"
        for detail in details:
            content = escape(detail.blocks[0].text)
            text += f"\n<blockquote expandable>{detail.summary}\n{content}</blockquote>"
        stats = _stats(user, settings, fields)
        if stats:
            text += "\n" + " · ".join(f"{STAT_LABELS[field]} {escape(value)}" for field, value in stats.items())

        rows = [[InlineKeyboardButton(**button.model_dump(exclude_none=True)) for button in links]] if links else []
        if votes:
            rows.append(votes)
        if not user.get("profile_private"):
            limits = await profile_limits(db, settings, user)
            text += "\n<blockquote expandable>Лимиты\n" + "\n".join(
                "  │  ".join(f"{icon} {value}" for icon, value in limits[index:index + 2])
                for index in range(0, len(limits), 2)
            ) + "</blockquote>"
            rows.append([
                ibtn("♻️ Восстановить", f"gprofile:limits:restore:{uid}"),
                ibtn("🎁 Подарить", f"gprofile:limits:gift:{uid}"),
            ])
        rows.append(commands)
        with bot_publication():
            sent = await bot.send_message(
                message.chat.id, text, parse_mode="HTML",
                reply_markup=InlineKeyboardMarkup(inline_keyboard=rows), **options,
            )
    if track and not audio_inline and not track['file_id'].startswith('catalog:'):
        try:
            if recipient_only:
                await bot.send_audio(
                    message.chat.id, track["file_id"], title=track["title"], performer=track["artist"] or None,
                    reply_markup=InlineKeyboardMarkup(inline_keyboard=[[commands[0]]]), **options,
                )
            else:
                await sent.reply_audio(track["file_id"], title=track["title"], performer=track["artist"] or None)
        except TelegramAPIError:
            pass
    if not recipient_only:
        await bind_ui_owner(db, sent, requester_id, "profile")
    return sent


async def edit_group_profile_rich(message: Message, rich_message: InputRichMessage) -> None:
    options = {"parse_mode": None, "rich_message": rich_message, "reply_markup": None}
    if getattr(message, "ephemeral_message_id", None) is not None and message.receiver_user:
        await message.bot.edit_ephemeral_message_text(
            message.chat.id, message.receiver_user.id, message.ephemeral_message_id, **options,
        )
    else:
        await message.edit_text(**options)


async def restore_group_profile_card(
    message: Message, db: Database, settings: Settings, user: dict[str, Any], requester_id: int,
) -> bool:
    """Return an edited purchase confirmation to the original profile in place."""
    recipient_only = getattr(message, "ephemeral_message_id", None) is not None
    if recipient_only and (not message.receiver_user or message.receiver_user.id != requester_id):
        return False
    fields = frozenset(FIELDS) if recipient_only else await public_fields(db, user)
    if not fields:
        return False
    body, avatar, track, *_ = await group_profile_body(
        db, settings, user, requester_id, message.bot, fields=fields, recipient_only=recipient_only,
    )
    with keep_in_chat(), bot_publication():
        for blocks in _rich_variants(body, avatar, track):
            try:
                await edit_group_profile_rich(message, InputRichMessage(blocks=blocks, skip_entity_detection=True))
                return True
            except (TelegramBadRequest, TelegramNotFound):
                continue
    return False



async def refresh_group_profile(message: Message, db: Database, settings: Settings, target_id: int) -> None:
    rich = message.rich_message
    blocks = _reusable(rich.model_dump(exclude_none=True)["blocks"]) if rich else []
    friend = next((
        button for block in blocks if block["type"] == "buttons" for button in block["buttons"]
        if button.get("callback_data") == f"{FRIEND_PREFIX}{target_id}"
    ), None)
    like_data = f"{LIKE_PREFIX}{target_id}"
    like = next((
        part["button"] for block in blocks if block["type"] == "paragraph" and isinstance(block["text"], list)
        for part in block["text"] if isinstance(part, dict) and part.get("type") == "button"
        and part["button"].get("callback_data") == like_data
    ), None)
    if friend is None and (rich or not message.reply_markup):
        return
    lock = _EDIT_LOCKS.setdefault((message.chat.id, message.message_id), Lock())
    async with lock:
        owner = await db.get_ui_owner(message.chat.id, message.message_id)
        user = await db.get_user(target_id)
        if owner is None or not user or user.get("profile_private"):
            return
        try:
            with keep_in_chat(), bot_publication():
                if friend is not None:
                    friend["text"] = await _friend_icon(db, owner, target_id)
                    if like is not None:
                        like["text"] = f"❤️ {await social_likes.count(db, target_id)}"
                    table = _table(_stats(user, settings, FIELDS))
                    blocks = [table if block["type"] == "table" else block for block in blocks]
                    await message.edit_text(
                        parse_mode=None, rich_message=InputRichMessage(blocks=blocks, skip_entity_detection=True),
                    )
                else:
                    markup = message.reply_markup.model_copy(deep=True)
                    for row in markup.inline_keyboard:
                        for button in row:
                            if button.callback_data == like_data:
                                button.text = f"❤️ {await social_likes.count(db, target_id)}"
                                await message.edit_reply_markup(reply_markup=markup)
                                return
        except TelegramAPIError:
            # The action already succeeded, even if this card has since expired.
            pass
