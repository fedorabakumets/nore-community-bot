from __future__ import annotations

import asyncio
import contextlib
import html
import logging
import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from random import choice
from typing import Any
from zoneinfo import ZoneInfo

from aiogram import BaseMiddleware, Bot, F, Router
from aiogram.dispatcher.event.bases import SkipHandler
from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramNotFound,
    TelegramRetryAfter,
    TelegramServerError,
)
from aiogram.filters import Command
from aiogram.filters.command import CommandObject
from aiogram.fsm.context import FSMContext
from aiogram.types import (
    CallbackQuery,
    ChatJoinRequest,
    ChatMemberRestricted,
    ChatMemberUpdated,
    ChatPermissions,
    EphemeralMessageParameters,
    FSInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputRichBlockButtons,
    InputRichBlockParagraph,
    InputRichMessage,
    LinkPreviewOptions,
    Message,
    MessageReactionUpdated,
    ReplyParameters,
    RichMessageButton,
    Update,
    User,
)
from aiogram.utils.keyboard import InlineKeyboardBuilder

from community_bot import rule_sanctions, social_likes
from community_bot.access import needs_reapplication
from community_bot.aliases import command_or_alias, is_command_message, remainder_args, strip_command_address
from community_bot.audit import (
    STATUS_RED,
    STATUS_YELLOW,
    SYSTEM_ACTOR_ID,
    duration_label,
    parse_punitive_args,
    parse_warn_args,
    person_label,
)
from community_bot.bot_identity import is_bot
from community_bot.config import COOKIE_PAYMENT_MESSAGE_QR, COOKIE_PAYMENT_URL, Settings
from community_bot.database import Database
from community_bot.domain import (
    NEGATIVE_REPUTATION_PHRASES,
    POSITIVE_REPUTATION_PHRASES,
    REPUTATION_DOWN_DELTA,
    REPUTATION_UP_DELTA,
    cookies_phrase,
    discounted_price,
    is_permanent_duration,
    parse_duration,
    parse_duration_or_permanent,
    reputation_delta,
    reputation_tier,
    transfer_amount,
    transfer_commission_percent,
)
from community_bot.ephemeral import delete_user_command, keep_in_chat, permanent_moderation_notice, reply_ttl
from community_bot.group_message_close import without_group_close
from community_bot.group_profile import LIKE_PREFIX, refresh_group_profile
from community_bot.helpers import (
    BOT_REPLY_TTL,
    can_manage_user,
    display_name,
    effective_role,
    has_permission,
    is_like_phrase,
    like_interaction,
    rank_of_user,
    register_telegram_user,
    resolve_command_target,
    resolve_member_mention,
    resolve_reply_target,
    safe_send,
    targeted_phrase,
    user_link,
    user_permissions,
)
from community_bot.keyboards import (
    admin_panel_keyboard,
    cookie_packages_keyboard,
    flow_reply_keyboard,
    freebie_keyboard,
    pet_species_keyboard,
    profile_transfer_keyboard,
    public_profile_keyboard,
    sbp_payment_keyboard,
    shop_category_keyboard,
    shop_confirm_keyboard,
    shop_home_keyboard,
    transfer_keyboard,
)
from community_bot.permissions import (
    PERM_ADMIN_PANEL,
    PERM_AUDIT,
    PERM_BAN,
    PERM_KICK,
    PERM_MUTE,
    PERM_PAYMENTS,
    PERM_PURGE,
    PERM_ROLES_ASSIGN,
    PERM_USERS_COOKIES,
    PERM_USERS_EDIT,
    PERM_WARN,
)
from community_bot.profile_fields import PROFILE_LINKS
from community_bot.reaction_authors import ReactionAuthors
from community_bot.recipient_errors import (
    dismiss_button,
    expire_error,
    message_error,
    send_error,
    send_reputation_error,
)
from community_bot.recipient_panel import (
    GROUP_TYPES,
    callback_reply,
    close_panel,
    panel_recipient,
    personal_reply,
    send_panel,
)
from community_bot.reply_rich import bot_publication
from community_bot.reputation_chat_access import sync_reputation_chat_access
from community_bot.shop_catalog import (
    IMMUNITY_HOURS,
    PET_SUPPLIES,
    cookie_rate_line,
    cookie_shop_member_text,
    format_rub,
    item_discount,
    item_label,
    shop_header_lines,
    shop_prices_for,
    valid_topup,
)
from community_bot.states import CookiePurchase, FlexiblePurchase, ProfileEdit
from community_bot.texts import REPUTATION_HELP_TEXT, STORE_HELP_TEXT
from community_bot.ui_owner import bind_ui_owner

router = Router(name="community")
moderation_router = Router(name="community_moderation")
_bulk_unmute_lock = asyncio.Lock()
_rule_sanction_lock = asyncio.Lock()
_RULE_PERMISSIONS = {"warn": (PERM_WARN,), "mute": (PERM_WARN, PERM_MUTE), "ban": (PERM_BAN,)}
_like_limit_notices: dict[int, float] = {}
_LIKE_NOTICE_COOLDOWN = 1800


@router.message(F.pinned_message)
async def hide_event_pin_notice(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if message.chat.id != settings.community_chat_id or not message.from_user or message.from_user.id != bot.id:
        raise SkipHandler
    from community_bot.events_api import is_rich_event_post

    if not await is_rich_event_post(db, message.chat.id, message.pinned_message.message_id):
        raise SkipHandler
    with contextlib.suppress(TelegramAPIError):
        await message.delete()


@router.chat_join_request()
async def community_join_request(request: ChatJoinRequest, db: Database, settings: Settings) -> None:
    """Record referrals while Telegram admins review requests."""
    if request.chat.id != settings.community_chat_id:
        return
    from community_bot.referral_campaign import remember_request

    await remember_request(db, request)


@router.chat_member()
async def community_membership_changed(event: ChatMemberUpdated, db: Database, settings: Settings, bot: Bot) -> None:
    if event.chat.id != settings.community_chat_id:
        return
    member = event.new_chat_member
    uid = member.user.id
    if member.user.is_bot:
        return
    from community_bot.referral_standings import is_member, note_membership

    joined = is_member(member)
    note_membership(bot, event.chat.id, uid, joined)
    if not event.from_user.is_bot:
        if member.status == ChatMemberStatus.KICKED:
            until = member.until_date.timestamp()
            await db.reset_banned_user(uid, until or None)
            return
        if event.old_chat_member.status == ChatMemberStatus.KICKED:
            await db.release_ban_reset(uid)
    previous = event.old_chat_member
    was_outside = previous.status in {ChatMemberStatus.LEFT, ChatMemberStatus.KICKED} or (
        previous.status == ChatMemberStatus.RESTRICTED and not previous.is_member
    )
    if joined and was_outside:
        invite = event.invite_link
        approved_request = not event.from_user.is_bot and (
            event.via_join_request or (invite and invite.creates_join_request)
        )
        if not approved_request or await needs_reapplication(db, uid):
            ban = await db.ban_reset_state(uid)
            try:
                if db.ban_is_active(ban):
                    until = ban["until"]
                    if until is None:
                        await bot.ban_chat_member(event.chat.id, uid)
                    else:
                        expiry = max(datetime.fromtimestamp(until, UTC), datetime.now(UTC) + timedelta(minutes=1))
                        await bot.ban_chat_member(event.chat.id, uid, until_date=expiry)
                else:
                    await kick_chat_member(bot, event.chat.id, uid)
            except TelegramAPIError as error:
                logging.getLogger(__name__).warning("Could not remove unapproved member (%s)", type(error).__name__)
            return
    if joined and (was_outside or isinstance(member, ChatMemberRestricted) and not member.can_send_messages):
        await register_telegram_user(db, member.user)
    if joined and was_outside:
        from community_bot.referral_campaign import record_join

        try:
            await record_join(db, event)
        except Exception:
            logging.getLogger(__name__).exception("Could not attribute a competition invite")
        moscow_day = event.date.astimezone(ZoneInfo("Europe/Moscow")).date()
        await db.remember_community_join(event.chat.id, uid, moscow_day.isoformat())
        from community_bot.welcome import send_member_welcome

        await send_member_welcome(bot, event.chat.id, member.user)


@router.my_chat_member()
async def recheck_contest_after_bot_role_change(event: ChatMemberUpdated, settings: Settings, bot: Bot) -> None:
    if event.chat.id == settings.community_chat_id and event.old_chat_member.status != event.new_chat_member.status:
        from community_bot.referral_standings import invalidate_memberships

        invalidate_memberships(bot)


async def is_profile_link_reply(db, message: Message) -> bool:
    if not message.from_user or not message.reply_to_message or not message.text:
        return False
    if not any(domain in message.text.casefold() for domain in ("t.me/", "telegram.me/", "twitch.tv/")):
        return False
    prompt = await db.fetchone(
        "SELECT user_id,expires_at,platform FROM profile_tgk_prompts WHERE chat_id=? AND message_id=?",
        (message.chat.id, message.reply_to_message.message_id),
    )
    if (not prompt or int(prompt["user_id"]) != message.from_user.id
            or str(prompt["expires_at"]) <= datetime.now(UTC).isoformat()):
        return False
    try:
        return bool(PROFILE_LINKS[prompt["platform"]].normalize(message.text))
    except ValueError:
        return False


async def text_moderation_reason(db, settings, flags, text, activity_count, *, allow_profile_link=False):
    blocked_reason = None
    if flags.get("quiet_hours") and 0 <= datetime.now(ZoneInfo(settings.timezone)).hour < 7:
        blocked_reason = "Включён ночной режим: чат открыт с 07:00."
    if flags.get("raid_mode") and activity_count <= 2:
        blocked_reason = "Включён рейд-режим: первые сообщения новых участников проходят проверку."
    if (flags.get("link_filter") and not allow_profile_link
            and any(marker in text.casefold() for marker in ("http://", "https://", "t.me/", "twitch.tv/"))):
        blocked_reason = "Ссылки сейчас запрещены настройками чата."
    if flags.get("word_filter") and text:
        from community_bot.life import matches_stop_word

        words = [str(row["word"]) for row in await db.list_stop_words()]
        if matches_stop_word(text, words):
            blocked_reason = "Слово из стоп-листа."
    return blocked_reason


class CommunityModerationMiddleware(BaseMiddleware):
    def __init__(self) -> None:
        self._messages: dict[tuple[int, int], deque[float]] = defaultdict(deque)
        self._admin_cache: dict[tuple[int, int], tuple[float, bool]] = {}
        self._restricted_notices: dict[int, float] = {}

    async def _is_telegram_admin(self, bot: Bot, chat_id: int, user_id: int) -> bool:
        key = (chat_id, user_id)
        now_monotonic = time.monotonic()
        cached = self._admin_cache.get(key)
        if cached and now_monotonic - cached[0] < 60:
            return cached[1]
        try:
            member = await bot.get_chat_member(chat_id, user_id)
            is_admin = member.status in {ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}
        except (TelegramBadRequest, TelegramForbiddenError):
            is_admin = False
        except (TelegramServerError, TelegramNetworkError, TelegramRetryAfter) as error:
            # Fail open on temporary Bot API outages: never mute a Telegram
            # administrator just because getChatMember returned 502.
            logging.getLogger(__name__).warning(
                "Telegram admin role unknown, skipping punitive moderation (%s)",
                type(error).__name__,
            )
            return cached[1] if cached else True
        self._admin_cache[key] = (now_monotonic, is_admin)
        return is_admin

    async def __call__(
        self,
        handler: Callable[[Message, dict[str, Any]], Awaitable[Any]],
        event: Message,
        data: dict[str, Any],
    ) -> Any:
        db = data.get("db")
        settings = data.get("settings")
        bot = data.get("bot")
        if event.chat.type in {"group", "supergroup"} and isinstance(db, Database) and event.from_user:
            if (
                isinstance(settings, Settings)
                and event.chat.id == settings.community_chat_id
                and await needs_reapplication(db, event.from_user.id)
            ):
                with contextlib.suppress(TelegramAPIError):
                    await event.delete()
                return None
            user = await register_telegram_user(db, event.from_user)
            # A Telegram mute alone is not an access check: a manual unmute,
            # a missed reputation update or a reconnect can restore posting.
            # Enforce the reputation gate before activity rewards and handlers.
            if (
                isinstance(settings, Settings)
                and isinstance(bot, Bot)
                and settings.community_chat_id
                and event.chat.id == settings.community_chat_id
                and not event.sender_chat
                and not event.from_user.is_bot
                and int(user["reputation"]) < settings.restricted_reputation_threshold
                and not await self._is_telegram_admin(bot, event.chat.id, event.from_user.id)
            ):
                with contextlib.suppress(TelegramAPIError):
                    await event.delete()
                await sync_reputation_chat_access(
                    db, settings, bot, event.chat.id,
                    event.from_user.id, int(user["reputation"]),
                )
                now = time.monotonic()
                if now - self._restricted_notices.get(event.from_user.id, -float("inf")) >= 600:
                    if len(self._restricted_notices) > 2000:
                        self._restricted_notices.clear()
                    self._restricted_notices[event.from_user.id] = now
                    with contextlib.suppress(TelegramAPIError):
                        await bot.send_message(
                            event.from_user.id,
                            "🔞 Репутация ниже бронзы. Писать в чат Норы нельзя. "
                            "Восстанови репутацию через магазин в личном чате с Норой.",
                        )
                return None
            if (
                isinstance(settings, Settings)
                and isinstance(bot, Bot)
                and event.chat.type in {"group", "supergroup"}
                and (not settings.community_chat_id or event.chat.id == settings.community_chat_id)
            ):
                if event.text and event.text.startswith("/") and not event.via_bot:
                    from community_bot.routers.profile import PROFILE_LINK_COMMAND

                    if await PROFILE_LINK_COMMAND(event, bot):
                        return await handler(event, data)
                flags = {str(row["key"]): bool(int(row["enabled"])) for row in await db.list_feature_flags()}
                activity_count, rewarded = await db.record_activity(
                    event.from_user.id,
                    event.chat.id,
                    flags.get("activity_rewards", True),
                )
                if activity_count >= 100:
                    from community_bot.life import unlock

                    await unlock(db, event.from_user.id, "messages_100")
                if rewarded and flags.get("activity_rewards", True):
                    pass
                chat_admin = await self._is_telegram_admin(bot, event.chat.id, event.from_user.id)
                member = (not chat_admin) and await rank_of_user(db, settings, event.from_user.id) < 40
                text = event.text or event.caption or ""
                allow_profile_link = (
                    member and flags.get("link_filter", False) and await is_profile_link_reply(db, event)
                )
                blocked_reason = (
                    await text_moderation_reason(
                        db, settings, flags, text, activity_count, allow_profile_link=allow_profile_link,
                    ) if member else None
                )
                media_filter_on = bool(flags.get("media_filter"))
                sticker_filter_on = bool(flags.get("sticker_filter"))
                has_media = bool(
                    event.photo
                    or event.video
                    or event.document
                    or event.audio
                    or event.voice
                    or event.animation
                    or event.video_note
                )
                if member and media_filter_on and has_media:
                    blocked_reason = "Медиа сейчас запрещены настройками чата."
                if member and sticker_filter_on and event.sticker:
                    blocked_reason = "Стикеры сейчас запрещены настройками чата."
                if member and flags.get("anti_flood"):
                    # Telegram batches updates after deploys and API outages.
                    # Only recent author timestamps count; never count how
                    # rapidly the backlog was delivered to the bot.
                    sent_at = (
                        event.date.timestamp() if isinstance(event.date, datetime)
                        else float(event.date)
                    )
                    arrival_age = datetime.now(UTC).timestamp() - sent_at
                    if 0 <= arrival_age <= 30:
                        key = (event.chat.id, event.from_user.id)
                        bucket = self._messages[key]
                        if bucket and sent_at < bucket[-1]:
                            bucket.clear()
                        bucket.append(sent_at)
                        while bucket and sent_at - bucket[0] > 10:
                            bucket.popleft()
                        if len(bucket) > 6:
                            blocked_reason = "Антифлуд: не больше 6 сообщений за 10 секунд."
                            with contextlib.suppress(TelegramAPIError):
                                await bot.restrict_chat_member(
                                    event.chat.id,
                                    event.from_user.id,
                                    permissions=ChatPermissions(can_send_messages=False),
                                    until_date=datetime.now(UTC) + timedelta(minutes=5),
                                )
                if blocked_reason:
                    with contextlib.suppress(TelegramAPIError):
                        await event.delete()
                    with contextlib.suppress(TelegramAPIError):
                        await bot.send_message(event.from_user.id, f"🛡 {blocked_reason}")
                    await db.log_admin_action(
                        SYSTEM_ACTOR_ID,
                        "delete_message",
                        str(event.from_user.id),
                        blocked_reason,
                        reason=blocked_reason,
                        actor_name="Система",
                        target_name=event.from_user.full_name,
                    )
                    return None
                if settings.community_chat_id == event.chat.id and flags.get("tamagotchi"):
                    from community_bot.pet_progress import record_message

                    await record_message(db, event)
        return await handler(event, data)


def _group_chat(message: Message) -> bool:
    return message.chat.type in {"group", "supergroup"}


async def _respond(
    message: Message,
    text: str,
    *,
    ephemeral: bool = True,
    ttl: float = BOT_REPLY_TTL,
    **kwargs: Any,
) -> Message:
    del ephemeral, ttl
    if is_command_message(message.text or message.caption or ""):
        return await message.answer(text, **kwargs)
    return await message.reply(text, **kwargs)


async def _sanction_details(message: Message, target_id: int, details: str, *, public_notice=None) -> None:
    if message.chat.type not in GROUP_TYPES:
        await _respond(message, details, parse_mode="HTML")
        return
    await personal_reply(message, details, parse_mode="HTML", short=True)
    if message.from_user and target_id != message.from_user.id:
        await send_error(
            message.bot, message.chat.id, target_id, details, parse_mode="HTML", dismissible=True,
            message_thread_id=message.message_thread_id if message.is_topic_message else None,
        )
    if public_notice:
        await _respond(message, public_notice, parse_mode="HTML")


async def _private_chat_notice(message: Message, bot: Bot) -> None:
    me = await bot.get_me()
    builder = InlineKeyboardBuilder()
    builder.button(text="Открыть бота", url=f"https://t.me/{me.username}?start=private")
    await personal_reply(
        message, "Чтобы получить личный ответ, сначала откройте бота и нажмите Start.",
        reply_markup=builder.as_markup(), short=True,
    )


async def _require_role(message: Message, db: Database, settings: Settings, minimum: str = "moderator") -> str | None:
    if not message.from_user:
        return None
    await register_telegram_user(db, message.from_user)
    role = await effective_role(db, settings, message.from_user.id)
    from community_bot.helpers import rank_of_role

    if await rank_of_user(db, settings, message.from_user.id) < await rank_of_role(db, minimum):
        await message_error(message, "Недостаточно прав для этой команды.")
        return None
    return role


async def _require_perm(message: Message, db: Database, settings: Settings, permission: str) -> str | None:
    if not message.from_user:
        return None
    await register_telegram_user(db, message.from_user)
    if not await has_permission(db, settings, message.from_user.id, permission):
        await message_error(message, "Недостаточно прав для этой команды.")
        return None
    return await effective_role(db, settings, message.from_user.id)


def _target_display(target: dict[str, object]) -> str:
    return user_link(int(target["user_id"]), display_name(target))


def _reputation_ping(settings: Settings, target: dict[str, object], value: int, text: str, pet_line: str | None) -> str:
    tier = reputation_tier(value, settings.restricted_reputation_threshold)
    extra = f"\n{pet_line}" if pet_line and "перехватил" not in pet_line else ""
    return f"{tier.emoji} {_target_display(target)}: {html.escape(text)}{extra}"


_SOCIAL_LINES = {
    "обнять": ("🫂 {actor} обнимает {target}.", "🤗 {actor} отправляет тёплые объятия {target}."),
    "пнуть": ("💢 {actor} пинает {target}.", "👟 {actor} отвешивает пинок {target}."),
    "ударить": ("💥 {actor} ударяет {target}.", "🥊 {actor} наносит удар участнику {target}."),
}


async def _give_like(
    db: Database, bot: Bot, actor, target, *, reaction_message: tuple[int, int] | None = None,
) -> str | None:
    if actor.is_bot or await is_bot(db, target, bot.id):
        return "Лайки доступны между участниками."
    return await social_likes.give(db, actor.id, int(target["user_id"]), reaction_message=reaction_message)


def _like_notice(actor: User, target) -> str:
    sender = user_link(actor.id, "@" + (actor.username or actor.full_name))
    recipient = user_link(int(target["user_id"]), "@" + (target.get("username") or display_name(target)))
    return f"❤️ {sender} лайкнул {recipient}"


async def _announce_like(message: Message, actor: User, target) -> None:
    with bot_publication(), keep_in_chat():
        await message.answer(_like_notice(actor, target), parse_mode="HTML")


def _claim_like_limit_notice(actor_id: int) -> float | None:
    now = time.monotonic()
    # Insertion order lets us discard expired entries without scanning all active ones.
    while _like_limit_notices:
        oldest = next(iter(_like_limit_notices))
        if now - _like_limit_notices[oldest] < _LIKE_NOTICE_COOLDOWN:
            break
        del _like_limit_notices[oldest]
    if actor_id in _like_limit_notices:
        return None
    _like_limit_notices[actor_id] = now
    return now


async def _send_like_limit_notice(
    bot: Bot, actor: User, chat_id: int, message_id: int, thread_id: int | None = None,
) -> None:
    claimed = _claim_like_limit_notice(actor.id)
    if claimed is None:
        return
    try:
        username = (await bot.me()).username
        text = (
            "💔 Лайк этому участнику уже поставлен. Сыграй в одну из игр, чтобы восстановить только лимит лайков, "
            "или сбрось все лимиты в магазине:"
        )
        buttons = []
        if username:
            base = f"https://t.me/{username}?startapp=nora_to_"
            buttons = [
                RichMessageButton(text="🃏 Дурак", url=f"{base}durak", style="primary"),
                RichMessageButton(text="🪵 Баррикада", url=f"{base}barricade", style="success"),
                RichMessageButton(text="🔴 DOT", url=f"{base}dot", style="primary"),
                RichMessageButton(text="♠️ Покер", url=f"{base}poker", style="success"),
                RichMessageButton(text="🏠 Нора", url=f"https://t.me/{username}?startapp=nora_lobby", style="primary"),
            ]
        rows = [buttons[i:i + 2] for i in range(0, len(buttons), 2)]
        close_row = [dismiss_button(actor.id)]
        blocks = [InputRichBlockParagraph(text=text)]
        blocks.extend(InputRichBlockButtons(align="center", buttons=row) for row in [*rows, close_row])
        reply = ReplyParameters(message_id=message_id, allow_sending_without_reply=True)
        ephemeral = EphemeralMessageParameters(receiver_user_id=actor.id)
        with bot_publication(), without_group_close(), reply_ttl(None):
            try:
                sent = await bot.send_rich_message(
                    chat_id, rich_message=InputRichMessage(blocks=blocks, skip_entity_detection=True),
                    reply_parameters=reply, message_thread_id=thread_id, ephemeral_message_parameters=ephemeral,
                )
            except (TelegramBadRequest, TelegramNotFound):
                markup = InlineKeyboardMarkup(inline_keyboard=[
                    [InlineKeyboardButton(**button.model_dump(exclude_none=True)) for button in row]
                    for row in rows
                ]) if rows else None
                sent = await bot.send_message(
                    chat_id, text, reply_markup=markup, reply_parameters=reply, message_thread_id=thread_id,
                    ephemeral_message_parameters=ephemeral,
                )
        expire_error(bot, sent, actor.id)
    except (TelegramNetworkError, TelegramServerError, OSError, TimeoutError):
        # The warning may already be visible even when the response is lost.
        return
    except BaseException:
        if _like_limit_notices.get(actor.id) == claimed:
            _like_limit_notices.pop(actor.id, None)
        raise


async def _can_manage_target(
    actor_id: int,
    target: dict[str, object],
    db: Database,
    settings: Settings,
) -> bool:
    return await can_manage_user(db, settings, actor_id, int(target["user_id"]))


def _full_permissions() -> ChatPermissions:
    return ChatPermissions(**dict.fromkeys(ChatPermissions.model_fields, True))


async def _take_target(
    message: Message,
    db: Database,
    settings: Settings,
    hint: str,
) -> tuple[dict[str, Any] | None, list[str]]:
    if not message.from_user:
        return None, []
    target, args, _ = await resolve_command_target(message, db)
    if not target:
        await message_error(message, hint)
        return None, args
    if int(target["user_id"]) == message.from_user.id:
        await message_error(message, "На себя эту команду закрыть нельзя.")
        return None, args
    if not await can_manage_user(db, settings, message.from_user.id, int(target["user_id"])):
        await message_error(message, "Ранг этого человека не ниже вашего — действие закрыто.")
        return None, args
    return target, args


async def _manual_sanction_target(
    message: Message, db: Database, settings: Settings, bot: Bot, hint: str,
) -> tuple[dict[str, Any] | None, list[str]]:
    target, args = await _take_target(message, db, settings, hint)
    if not target:
        return None, args
    target_id = int(target["user_id"])
    if target_id == bot.id:
        await message_error(message, "Нора не может применить эту команду к себе. Выбери сообщение участника.")
        return None, args
    if settings.is_owner(target_id) or target.get("role") in {"admin", "owner"}:
        await message_error(message, "Эта команда не применяется к администраторам или владельцу.")
        return None, args
    try:
        member = await bot.get_chat_member(message.chat.id, target_id)
    except TelegramAPIError:
        await message_error(message, "Не удалось проверить статус участника в Telegram. Попробуйте позже.")
        return None, args
    if member.status in {ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}:
        await message_error(message, "Эта команда не применяется к администраторам или владельцу.")
        return None, args
    return target, args


def _owner_manual_sanction_args(args: list[str], action: str) -> tuple[timedelta | None, str, bool]:
    parse = parse_duration_or_permanent if action == "ban" else parse_duration
    if args and (duration := parse(args[0])) is not None:
        return duration, " ".join(args[1:]), False
    # Keep bare sanctions finite; a permanent ban must be explicit.
    default = {"mute": timedelta(hours=1), "ban": timedelta(days=1)}.get(action)
    return default, " ".join(args), default is not None


def _sanction_reason_text(reason: str) -> str:
    return f" · {html.escape(reason)}" if reason else ""


async def restrict_mute(bot: Bot, chat_id: int, user_id: int, duration: timedelta) -> None:
    kwargs: dict[str, Any] = {"permissions": ChatPermissions(can_send_messages=False)}
    if not is_permanent_duration(duration):
        kwargs["until_date"] = datetime.now(UTC) + duration
    await bot.restrict_chat_member(chat_id, user_id, **kwargs)


async def _delete_message_ids(bot: Bot, chat_id: int, message_ids: list[int]) -> int:
    unique = [item for item in dict.fromkeys(message_ids) if item > 0]
    removed = 0
    for index in range(0, len(unique), 100):
        chunk = unique[index : index + 100]
        try:
            await bot.delete_messages(chat_id, chunk)
            removed += len(chunk)
        except (TelegramBadRequest, TelegramForbiddenError, AttributeError):
            for message_id in chunk:
                with contextlib.suppress(TelegramBadRequest, TelegramForbiddenError):
                    await bot.delete_message(chat_id, message_id)
                    removed += 1
    return removed


@router.message(command_or_alias("question"), F.chat.type.in_({"group", "supergroup"}))
async def question_in_group(message: Message) -> None:
    await personal_reply(
        message, "Тикет открывается в личке с ботом: напишите «вопрос» или нажмите «🎫 Тикет».", short=True
    )


@router.message(command_or_alias("commands", "help"), F.chat.type.in_({"group", "supergroup"}))
@router.message(F.chat.type.in_({"group", "supergroup"}), F.text, Command("commands", magic=~F.args))
async def group_commands(message: Message, bot: Bot, db: Database, settings: Settings) -> None:
    from community_bot.commands_guide import send_commands_card

    if strip_command_address(message.text or message.caption or "") is None:
        from community_bot.command_registry import get_command

        view = get_command("commands")
        if view and (not view.enabled or not view.allows(message.chat.type)):
            return
        await delete_user_command(message, bot)
    await send_commands_card(message, bot, db=db, settings=settings)


@router.message(command_or_alias("cinema"), F.chat.type.in_({"group", "supergroup"}))
async def cinema_from_chat(message: Message, bot: Bot, settings: Settings, nora_cinema=None) -> None:
    if message.chat.id != settings.community_chat_id or not message.from_user or message.sender_chat:
        return
    if not nora_cinema:
        await message_error(message, "Кинотеатр пока недоступен.")
        return
    media = message.reply_to_message
    if not media:
        await message_error(message, "Ответь «Нора, в кино» на видео MP4 до 20 МБ.")
        return
    try:
        await nora_cinema.import_clip(bot, media)
    except ValueError as error:
        await message_error(message, str(error))
        return
    await personal_reply(message, "Ролик в кинотеатре. Открой список «Видео из Telegram» в зале.", short=True)


@router.message(command_or_alias("pogoda"), F.chat.type.in_({"group", "supergroup"}))
async def group_weather(message: Message, settings: Settings) -> None:
    from community_bot.morning import weather_reply

    now = datetime.now(ZoneInfo(settings.timezone))
    await personal_reply(
        message, await weather_reply(now),
        parse_mode="HTML",
        link_preview_options=LinkPreviewOptions(is_disabled=True),
    )


@router.message(command_or_alias("reputation"), F.chat.type.in_({"group", "supergroup"}))
async def reputation_help(message: Message) -> None:
    await personal_reply(message, REPUTATION_HELP_TEXT, parse_mode="HTML")


@router.message(command_or_alias("store"), F.chat.type.in_({"group", "supergroup"}))
async def store_help(message: Message) -> None:
    await personal_reply(message, STORE_HELP_TEXT, parse_mode="HTML")


@router.message(command_or_alias("updates"), F.chat.type.in_({"group", "supergroup"}))
async def group_updates(message: Message, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    if not await has_permission(db, settings, message.from_user.id, PERM_ADMIN_PANEL):
        return
    from community_bot.updates import updates_text

    await personal_reply(message, updates_text(), parse_mode="HTML")


@router.message(command_or_alias("admin"), F.chat.type.in_({"group", "supergroup"}))
async def open_admin_from_group(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not message.from_user:
        return
    if not await has_permission(db, settings, message.from_user.id, PERM_ADMIN_PANEL):
        await message_error(message, "Недостаточно прав для админ-панели.")
        return
    pending = len(await db.pending_applications(limit=100))
    orders = await db.fetchone("SELECT COUNT(*) AS count FROM cookie_orders WHERE status = 'pending'")
    text = (
        "🛡 <b>Админ-панель</b>\n\n"
        f"Анкет на проверке: <b>{pending}</b>\n"
        f"Платежей на проверке: <b>{int(orders['count']) if orders else 0}</b>"
    )
    from community_bot.routers.private import _web_admin_markup

    web_markup = await _web_admin_markup(db, settings, message.from_user.id)
    try:
        await bot.send_message(
            message.from_user.id,
            text,
            parse_mode="HTML",
            reply_markup=web_markup or admin_panel_keyboard(
                await user_permissions(db, settings, message.from_user.id),
                await db.dashboard_stats(),
            ),
        )
    except (TelegramForbiddenError, TelegramBadRequest):
        await _private_chat_notice(message, bot)


@router.message(command_or_alias("card"), F.chat.type.in_({"group", "supergroup"}))
async def staff_user_card(message: Message, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    if not (
        await has_permission(db, settings, message.from_user.id, PERM_USERS_EDIT)
        or await has_permission(db, settings, message.from_user.id, PERM_USERS_COOKIES)
        or await has_permission(db, settings, message.from_user.id, PERM_ADMIN_PANEL)
    ):
        return
    target, args, _ = await resolve_command_target(message, db)
    if not target or args:
        await message_error(message, "Ответьте «Нора карточка» или напишите «Нора карточка @имя».")
        return
    pet = await db.get_pet(int(target["user_id"]), settle=False)
    note = str(target.get("moderator_note") or "").strip() or "нет"
    pet_line = str(pet["name"]) if pet else "нет"
    await send_panel(
        message, message.from_user.id,
        f"👤 <b>{html.escape(person_label(target))}</b> · <code>{target['user_id']}</code>\n"
        f"Роль: {html.escape(str(target['role']))}\n"
        f"Репутация: <b>{target['reputation']}</b> · 🍪 {target['cookies']}\n"
        f"Варны: {target['warnings']} · щиты: {int(target.get('hate_shields') or 0)}\n"
        f"Питомец: {html.escape(str(pet_line))}\n"
        f"Заметка: {html.escape(note)}",
        parse_mode="HTML",
    )


@router.message(command_or_alias("id"))
async def show_identifiers(message: Message, bot: Bot) -> None:
    user_id = message.from_user.id if message.from_user else "—"
    text = f"Ваш Telegram ID: <code>{user_id}</code>\nID этого чата: <code>{message.chat.id}</code>"
    if _group_chat(message) and message.from_user:
        try:
            await bot.send_message(message.from_user.id, text, parse_mode="HTML")
        except (TelegramForbiddenError, TelegramBadRequest):
            await _private_chat_notice(message, bot)
        return
    await message.answer(text, parse_mode="HTML")


@router.message(command_or_alias("mute"), F.chat.type.in_({"group", "supergroup"}))
async def mute_member(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_MUTE) or not message.from_user:
        return
    target, args = await _manual_sanction_target(
        message, db, settings, bot, "Ответьте «Нора мут 30m флуд» или напишите «Нора мут @имя 30m флуд».",
    )
    if not target:
        return
    if settings.is_owner(message.from_user.id):
        duration, reason, used_default = _owner_manual_sanction_args(args, "mute")
        error = None
    else:
        duration, reason, error = parse_punitive_args(args, need_duration=True)
        used_default = False
    if error or duration is None:
        await message_error(message, error or "Нужны время и причина. Пример: /mute 30m флуд")
        return
    label = duration_label(duration)
    try:
        await restrict_mute(bot, message.chat.id, int(target["user_id"]), duration)
    except (TelegramBadRequest, TelegramForbiddenError) as exc:
        await message_error(message, f"Telegram отказал в муте: {exc}")
        return
    await db.log_admin_action(
        message.from_user.id,
        "mute",
        str(target["user_id"]),
        label,
        reason=reason,
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        default_duration=used_default,
    )
    await _sanction_details(
        message, int(target["user_id"]),
        f"🔇 {_target_display(target)} получает мут на {label}{_sanction_reason_text(reason)}.",
        public_notice=f"🔇 {_target_display(target)} получил мут.",
    )


@router.callback_query(
    F.data.regexp(rf"^{LIKE_PREFIX}[1-9][0-9]{{0,15}}$"), F.message.chat.type.in_({"group", "supergroup"}),
)
async def profile_like(callback: CallbackQuery, db: Database, settings: Settings, bot: Bot) -> None:
    message = callback.message
    if not isinstance(message, Message) or not callback.data:
        await callback.answer("Профиль больше недоступен.")
        return
    if settings.community_chat_id and message.chat.id != settings.community_chat_id:
        await callback.answer("Лайки доступны в основном чате Норы.", show_alert=True)
        return
    target_id = int(callback.data.removeprefix(LIKE_PREFIX))
    target = await db.get_user(target_id)
    if target is None:
        await callback.answer("Профиль больше недоступен.")
        return
    error = await _give_like(db, bot, callback.from_user, target)
    await callback.answer(error or "Лайк отправлен ❤️", show_alert=bool(error))
    if not error:
        await _announce_like(message, callback.from_user, target)
    await refresh_group_profile(message, db, settings, target_id)


@router.callback_query(F.data.startswith("profile_action:"), F.message.chat.type.in_({"group", "supergroup"}))
async def profile_action(callback: CallbackQuery, db: Database, settings: Settings, bot: Bot) -> None:
    if not callback.data or not callback.message:
        return
    _, action, raw_target_id = callback.data.split(":")
    target_id = int(raw_target_id)
    is_reputation = action in {"rep_up", "rep_down"}

    async def action_error(text):
        if not is_reputation:
            await callback.answer(text, show_alert=True)
            return
        await callback.answer()
        await send_reputation_error(
            bot, callback.message.chat.id, callback.from_user.id, text,
            message_thread_id=callback.message.message_thread_id if callback.message.is_topic_message else None,
        )

    target = await db.get_user(target_id)
    if not target:
        await action_error("Пользователь не найден.")
        return
    if action == "transfer":
        if callback.from_user.id == target_id:
            await callback.answer("Нельзя перевести печеньки самому себе.", show_alert=True)
            return
        await callback.answer()
        await callback_reply(
            callback, "Выберите сумму перевода.", reply_markup=profile_transfer_keyboard(target_id),
        )
        return
    if action == "back":
        if panel_recipient(callback.message) == callback.from_user.id:
            await close_panel(callback.message, callback.from_user.id)
        else:
            await callback.message.edit_reply_markup(reply_markup=public_profile_keyboard(target_id))
        await callback.answer()
        return
    actor = await register_telegram_user(db, callback.from_user)
    if callback.from_user.id == target_id:
        await action_error("С собой это действие выполнить нельзя.")
        return
    if action == "hug":
        tier = reputation_tier(int(actor["reputation"]), settings.restricted_reputation_threshold)
        if tier.daily_actions == 0:
            await callback.answer(
                "Ваш уровень репутации не позволяет взаимодействовать с участниками.",
                show_alert=True,
            )
            return
        await callback.answer("Объятия отправлены 💌")
        await callback.message.answer(
            f"💌 {user_link(callback.from_user.id, callback.from_user.full_name)} обнимает "
            f"{_target_display(target)} 🤗",
            parse_mode="HTML",
        )
        return
    if not is_reputation:
        return
    if await is_bot(db, target):
        await action_error("Репутация ботов не меняется.")
        return
    delta = REPUTATION_UP_DELTA if action == "rep_up" else REPUTATION_DOWN_DELTA
    timezone = ZoneInfo(settings.timezone)
    local_date = datetime.now(timezone).date()
    from community_bot.reputation import change_community_reputation

    ok, text, new_value, pet_line = await change_community_reputation(
        db, settings, actor, target, delta, local_date
    )
    if not ok or new_value is None:
        await action_error(text)
        return
    access = None
    if callback.message.chat.id == settings.community_chat_id:
        access = await sync_reputation_chat_access(
            db, settings, bot, callback.message.chat.id, target_id, new_value,
            allow_legacy_recovery=delta > 0,
        )
    if callback.message.chat.id == settings.community_chat_id and not callback.from_user.is_bot:
        from community_bot.pet_progress import record_telegram_event

        await record_telegram_event(
            db, callback.from_user.id, "plus" if delta > 0 else "minus",
            (callback.message.chat.id, f"callback:{callback.id}", datetime.now(UTC)),
        )
    if delta > 0:
        from community_bot.life import unlock

        await unlock(db, callback.from_user.id, "first_plus")
    await callback.answer(text[:180])
    await callback.message.answer(
        _reputation_ping(settings, target, new_value, text, pet_line),
        parse_mode="HTML",
    )
    if pet_line and "перехватил" in pet_line:
        from community_bot.notify import emit

        await send_error(
            bot, callback.message.chat.id, target_id, pet_line, dismissible=True,
            message_thread_id=callback.message.message_thread_id if callback.message.is_topic_message else None,
        )
        await emit(bot, db, target_id, "pet", pet_line)
    if callback.message.chat.id == settings.community_chat_id:
        if new_value < settings.restricted_reputation_threshold:
            await callback.message.answer("🔞 Репутация ниже 50: отправка сообщений в чат ограничена.")
        elif access == "restored":
            await callback.message.answer("✅ Репутация снова от 50: доступ к чату восстановлен.")
    if isinstance(callback.message, Message):
        await refresh_group_profile(callback.message, db, settings, target_id)


@router.callback_query(F.data.startswith("profile_transfer:"), F.message.chat.type.in_({"group", "supergroup"}))
async def profile_transfer(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.data or not callback.message:
        return
    _, raw_target_id, raw_amount = callback.data.split(":")
    target_id = int(raw_target_id)
    amount = int(raw_amount)
    if callback.from_user.id == target_id:
        await callback.answer("Нельзя перевести печеньки самому себе.", show_alert=True)
        return
    sender = await register_telegram_user(db, callback.from_user)
    target = await db.get_user(target_id)
    if not target:
        await callback.answer("Пользователь не найден.", show_alert=True)
        return
    if amount > int(sender["cookies"]):
        await callback.answer(f"Недостаточно печенек. Ваш баланс: {sender['cookies']} 🍪.", show_alert=True)
        return
    percent = transfer_commission_percent(
        int(sender["reputation"]),
        settings.restricted_reputation_threshold,
    )
    received = amount * (100 - percent) // 100
    if received <= 0:
        await callback.answer("После комиссии получателю ничего не останется.", show_alert=True)
        return
    transfer_id = await db.create_transfer(callback.from_user.id, target_id, amount)
    await callback.answer()
    await callback_reply(
        callback,
        f"<b>Перевод · {amount} 🍪</b>\nПолучатель: {_target_display(target)}\n"
        f"Комиссия {percent}% (по уровню репутации), пользователь получит {received} 🍪.",
        parse_mode="HTML",
        reply_markup=transfer_keyboard(transfer_id), edit=True,
    )


async def _lift_community_mutes(bot: Bot, db: Database, settings: Settings, actor_id: int) -> str:
    chat_id = settings.community_chat_id
    chat = await bot.get_chat(chat_id)
    bot_member = await bot.get_chat_member(chat_id, bot.id)
    if bot_member.status != ChatMemberStatus.CREATOR and not getattr(bot_member, "can_restrict_members", False):
        return "Норе нужно право «Блокировка участников» в Telegram."

    opened_text = chat.permissions is not None and not chat.permissions.can_send_messages
    if opened_text:
        permissions = chat.permissions.model_copy(update={"can_send_messages": True})
        await bot.set_chat_permissions(chat_id, permissions, use_independent_chat_permissions=True)

    lifted = skipped = errors = 0
    wait_seconds = 0
    if chat.type == "supergroup":
        for row in await db.list_all_users():
            uid = int(row["user_id"])
            if uid <= 0 or uid == bot.id:
                continue
            try:
                member = await bot.get_chat_member(chat_id, uid)
                if not isinstance(member, ChatMemberRestricted) or not member.is_member or member.can_send_messages:
                    continue
                if (
                    int(row["reputation"]) < settings.restricted_reputation_threshold
                    or not await can_manage_user(db, settings, actor_id, uid)
                    or await needs_reapplication(db, uid)
                ):
                    skipped += 1
                    continue
                await bot.restrict_chat_member(
                    chat_id, uid, permissions=_full_permissions(), use_independent_chat_permissions=True,
                )
                lifted += 1
            except TelegramRetryAfter as error:
                wait_seconds = error.retry_after
                break
            except TelegramAPIError:
                errors += 1

    text = (
        f"{'Отправка текста в чате открыта.' if opened_text else 'Общего запрета на текст не было.'}\n"
        f"Личных мутов снято: {lifted}."
    )
    if skipped:
        text += f"\nПропущено по рангу или статусу допуска: {skipped}."
    if errors:
        text += f"\nОшибок Telegram при проверке или снятии: {errors}."
    if wait_seconds:
        text += f"\nTelegram прервал проверку по лимиту. Повтори команду через {wait_seconds} сек."
    return text


@moderation_router.message(command_or_alias("unmute_all"), F.text)
async def unmute_all_members(
    message: Message, command: CommandObject, db: Database, settings: Settings, bot: Bot,
) -> None:
    chat_id = settings.community_chat_id
    if message.sender_chat or not message.from_user or message.from_user.is_bot:
        return
    if message.chat.type != "private" and message.chat.id != chat_id:
        return
    if not await _require_perm(message, db, settings, PERM_MUTE):
        return
    if command.args:
        await message_error(message, "Напиши «Нора размут всех» без дополнительных слов.")
        return
    if not chat_id:
        await message_error(message, "ID чата сообщества не настроен.")
        return
    if _bulk_unmute_lock.locked():
        await message_error(message, "Нора уже проверяет муты в чате.")
        return
    async with _bulk_unmute_lock:
        try:
            result = await _lift_community_mutes(bot, db, settings, message.from_user.id)
        except TelegramAPIError:
            result = "Telegram не дал проверить или изменить общие права чата."
        await db.log_admin_action(
            message.from_user.id, "unmute_all", str(chat_id), result, actor_name=message.from_user.full_name,
        )
    await personal_reply(message, result, short=True)


@router.message(command_or_alias("unmute"), F.chat.type.in_({"group", "supergroup"}))
async def unmute_member(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_MUTE) or not message.from_user:
        return
    target, args = await _take_target(message, db, settings, "Ответьте человеку или напишите «Нора размут @имя».")
    if not target:
        return
    if int(target["reputation"]) < settings.restricted_reputation_threshold:
        await message_error(message, "🔞 Репутация ниже бронзы: сначала нужно её восстановить.")
        return
    try:
        await bot.restrict_chat_member(message.chat.id, int(target["user_id"]), permissions=_full_permissions())
    except (TelegramBadRequest, TelegramForbiddenError) as exc:
        await message_error(message, f"Telegram отказал: {exc}")
        return
    await db.log_admin_action(
        message.from_user.id,
        "unmute",
        str(target["user_id"]),
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=" ".join(args),
    )
    await _sanction_details(message, int(target["user_id"]), f"🔊 Мут с {_target_display(target)} снят.")


@router.message(command_or_alias("kick"), F.chat.type.in_({"group", "supergroup"}))
async def kick_member(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_KICK) or not message.from_user:
        return
    target, args = await _take_target(
        message, db, settings, "Ответьте «Нора кик реклама» или напишите «Нора кик @имя реклама».",
    )
    if not target:
        return
    _, reason, error = parse_punitive_args(args, need_duration=False)
    if error:
        await message_error(message, error)
        return
    target_id = int(target["user_id"])
    try:
        await kick_chat_member(bot, message.chat.id, target_id)
    except (TelegramBadRequest, TelegramForbiddenError) as exc:
        await message_error(message, f"Telegram отказал в кике: {exc}")
        return
    await db.log_admin_action(
        message.from_user.id,
        "kick",
        str(target_id),
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=reason,
    )
    await _sanction_details(
        message, int(target["user_id"]),
        f"👢 {_target_display(target)} исключён из чата · {html.escape(reason)}.",
        public_notice=f"👢 {_target_display(target)} исключён из чата.",
    )


async def kick_chat_member(bot: Bot, chat_id: int, target_id: int) -> None:
    # The temporary restriction expires even if Telegram rejects the follow-up request.
    await bot.ban_chat_member(chat_id, target_id, until_date=datetime.now(UTC) + timedelta(minutes=1))
    await bot.unban_chat_member(chat_id, target_id, only_if_banned=True)


async def apply_chat_ban(
    bot: Bot, db: Database, settings: Settings, chat_id: int, target_id: int, duration: timedelta,
) -> bool:
    until = None if is_permanent_duration(duration) else datetime.now(UTC) + duration
    await bot.ban_chat_member(chat_id, target_id, **({"until_date": until} if until else {}))
    resets_account = chat_id == settings.community_chat_id or not settings.community_chat_id
    if resets_account:
        await db.reset_banned_user(target_id, until.timestamp() if until else None)
    return resets_account


async def lift_chat_ban(bot: Bot, db: Database, settings: Settings, chat_id: int, target_id: int) -> None:
    await bot.unban_chat_member(chat_id, target_id, only_if_banned=True)
    if chat_id == settings.community_chat_id or not settings.community_chat_id:
        await db.release_ban_reset(target_id)


@moderation_router.message(command_or_alias("ban"), F.chat.type.in_({"group", "supergroup"}))
async def ban_member(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_BAN) or not message.from_user:
        return
    target, args = await _manual_sanction_target(
        message, db, settings, bot, "Ответьте «Нора бан 7d спам» или напишите «Нора бан @имя 7d спам».",
    )
    if not target:
        return
    if settings.is_owner(message.from_user.id):
        duration, reason, used_default = _owner_manual_sanction_args(args, "ban")
        error = None
    else:
        duration, reason, error = parse_punitive_args(args, need_duration=True, allow_permanent=True)
        used_default = False
    if error or duration is None:
        await message_error(message, error or "Нужны время и причина. Пример: /ban 7d скам или /ban навсегда скам")
        return
    label = duration_label(duration)
    target_id = int(target["user_id"])
    try:
        resets_account = await apply_chat_ban(bot, db, settings, message.chat.id, target_id, duration)
    except (TelegramBadRequest, TelegramForbiddenError) as exc:
        await message_error(message, f"Telegram отказал в бане: {exc}")
        return
    await db.log_admin_action(
        message.from_user.id,
        "ban",
        str(target["user_id"]),
        label,
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=reason,
        default_duration=used_default,
    )
    await _sanction_details(
        message, int(target["user_id"]),
        (f"⛔ {_target_display(target)} заблокирован на {label}{_sanction_reason_text(reason)}."
        + (" Профиль и прогресс сброшены." if resets_account else "")),
        public_notice=f"⛔ {_target_display(target)} заблокирован.",
    )


@moderation_router.message(command_or_alias("unban"), F.chat.type.in_({"group", "supergroup"}))
async def unban_member(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_BAN) or not message.from_user:
        return
    stored, args, explicit = await resolve_command_target(message, db)
    target_id: int | None = None
    if not explicit and args and args[0].lstrip("-").isdigit():
        target_id = int(args[0])
        stored = await db.get_user(target_id)
        args = args[1:]
    elif stored:
        target_id = int(stored["user_id"])
    if target_id is None:
        await message_error(message, "Ответьте «Нора разбан причина» или укажите @имя либо Telegram ID перед причиной.")
        return
    reason = " ".join(args)
    if len(reason) < 2:
        await message_error(message, "Нужна причина разбана — минимум два символа.")
        return
    if stored and not await can_manage_user(db, settings, message.from_user.id, target_id):
        await message_error(message, "Ранг этого человека не ниже вашего — действие закрыто.")
        return
    try:
        await lift_chat_ban(bot, db, settings, message.chat.id, target_id)
    except (TelegramBadRequest, TelegramForbiddenError) as exc:
        await message_error(message, f"Telegram отказал: {exc}")
        return
    await db.log_admin_action(
        message.from_user.id,
        "unban",
        str(target_id),
        actor_name=message.from_user.full_name,
        target_name=person_label(stored, str(target_id)),
        reason=reason,
    )
    await _sanction_details(message, target_id, f"Пользователь разблокирован · {html.escape(reason)}.")


async def _can_use_rule_commands(message: Message, db: Database, settings: Settings) -> bool:
    actor = message.from_user
    if actor is None or actor.is_bot or message.sender_chat:
        return False
    if not settings.community_chat_id or (message.chat.type != "private"
                                          and message.chat.id != settings.community_chat_id):
        await message_error(message, "Команда работает в основном чате Норы и в личке бота.")
        return False
    if (await has_permission(db, settings, actor.id, PERM_WARN)
            or await has_permission(db, settings, actor.id, PERM_BAN)):
        return True
    await message_error(message, "Недостаточно прав для этой команды.")
    return False


@moderation_router.message(command_or_alias("punish"), F.chat.type.in_({"private", "group", "supergroup"}))
async def punish_by_rule(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    actor, chat_id = message.from_user, settings.community_chat_id
    if not await _can_use_rule_commands(message, db, settings) or actor is None or chat_id is None:
        return
    reply = message.reply_to_message if message.chat.id == chat_id else None
    target, args, explicit = await resolve_command_target(message, db)
    if not target or (not explicit and not reply):
        await message_error(message, "Ответьте «Нора нарушение 2.1.1» или напишите «/punish @имя 2.1.1».")
        return
    target_id = int(target["user_id"])
    if reply and (reply.sender_chat or not reply.from_user or reply.from_user.id != target_id):
        await message_error(
            message, "Укажите участника, которому принадлежит сообщение, или отправьте команду отдельно.",
        )
        return
    try:
        codes, private = rule_sanctions.parse_codes(args)
    except ValueError as exc:
        await message_error(message, str(exc), parse_mode=None)
        return

    async with _rule_sanction_lock:
        result = await _apply_rule_case(message, db, settings, bot, actor, target, codes, private, reply)
    if isinstance(result, str):
        await personal_reply(message, result, parse_mode=None, short=True)
        return

    case_id, decision, kept_mute = result
    sanction = decision.sanction.label
    if decision.banned == ("2.6",):
        sanction += " за общий рецидив (2.6)"
    if kept_mute:
        sanction += ". Действующий мут сохранён"
    reference = f"Дело №{case_id} · пункты {', '.join(codes)}"
    labels = ", ".join(dict.fromkeys(rule_sanctions.BY_CODE[code].title for code in codes))
    actor_name = actor.full_name
    actor_link = user_link(actor.id, actor_name)
    appeal = "Обжалование: напишите «вопрос» боту в течение 24 часов."
    try:
        delivered = bool(await bot.send_message(
            target_id, f"Нора · {reference}\n{labels}\n"
            f"Санкция: {sanction}.\nВыдал: {actor_name}.\n{appeal}",
            parse_mode=None,
        ))
    except TelegramAPIError:
        delivered = False
    details = (
        f"<b>{html.escape(reference)}</b>\n"
        f"Участник: {_target_display(target)}\n"
        f"Выдал: {actor_link}\n"
        f"Санкция: <b>{html.escape(sanction)}</b>"
    )
    if message.chat.type in GROUP_TYPES and not private:
        # A successful public ruling is a moderation record, not a transient command reply.
        with bot_publication(), without_group_close(), permanent_moderation_notice():
            await message.answer(f"{details}\n\n{appeal}", parse_mode="HTML")
    elif message.chat.type == "private":
        notice = "" if delivered else "\nУчастнику не удалось доставить сообщение в личку."
        await personal_reply(message, details + notice, parse_mode="HTML")
    else:
        # Keep rulings based on private correspondence visible only to the issuing staff member.
        await personal_reply(message, f"{details}\n\n{appeal}", parse_mode="HTML")


async def _apply_rule_case(
    message: Message, db: Database, settings: Settings, bot: Bot, actor: User, target: dict[str, Any],
    codes: tuple[str, ...], private: bool, reply: Message | None,
) -> tuple[int, rule_sanctions.Decision, bool] | str:
    chat_id = settings.community_chat_id
    assert chat_id is not None
    target_id = int(target["user_id"])
    if (target_id == actor.id or await is_bot(db, target, bot.id)
            or not await can_manage_user(db, settings, actor.id, target_id)):
        return "Наказать можно только участника с более низким рангом."
    source_id = reply.message_id if reply else message.message_id
    source = f"{message.chat.id}:{source_id}"
    prefix = rule_sanctions.case_prefix(target_id) + source + ":"
    cases = await rule_sanctions.case_history(db, target_id)
    existing = next((case for key, case in cases.items() if key.startswith(prefix) and not case.voided), None)
    if existing:
        return f"По этому сообщению уже вынесено решение №{existing.audit_id}."
    pending = await db.fetchone(
        """SELECT pending.id FROM admin_audit_log pending
           WHERE pending.target=? AND pending.action='rule_pending'
             AND NOT EXISTS (
               SELECT 1 FROM admin_audit_log void
               WHERE void.action='rule_void' AND void.target=pending.target AND void.details=CAST(pending.id AS TEXT)
             )
           ORDER BY pending.id DESC LIMIT 1""",
        (str(target_id),),
    )
    if pending:
        return f"Результат дела №{pending['id']} требует ручной проверки в журнале и Telegram."
    now = datetime.now(UTC)
    decision = rule_sanctions.decide(codes, private, list(cases.values()), now.timestamp())
    sanction = decision.sanction
    for permission in _RULE_PERMISSIONS[sanction.kind]:
        if not await has_permission(db, settings, actor.id, permission):
            return "Недостаточно прав для рассчитанной санкции. Передайте случай администратору."
    try:
        member = await bot.get_chat_member(chat_id, target_id)
    except TelegramAPIError:
        return "Не удалось проверить статус участника в Telegram. Попробуйте позже."
    if member.status in {ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR, ChatMemberStatus.KICKED}:
        return "Участник защищён правами Telegram или уже заблокирован."

    reason = "Пункты " + ", ".join(codes) + (" · личные сообщения" if private else "")
    details = sanction.label
    if decision.banned == ("2.6",):
        details += " · общий рецидив (2.6)"
    evidence = f"|src:{source}" if reply else ""
    audit_id = await db.log_admin_action(
        actor.id, "rule_pending", str(target_id), details + evidence, reason=reason, status=STATUS_YELLOW,
        actor_name=actor.full_name, target_name=person_label(target),
    )
    kept_mute = False
    until = datetime.now(UTC) + timedelta(days=sanction.days)
    try:
        if sanction.kind == "ban":
            applied = await bot.ban_chat_member(chat_id, target_id, **({"until_date": until} if sanction.days else {}))
        elif sanction.kind == "mute":
            if isinstance(member, ChatMemberRestricted) and not member.can_send_messages:
                kept_mute = member.until_date.timestamp() == 0 or member.until_date >= until
            applied = kept_mute or await bot.restrict_chat_member(
                chat_id, target_id, permissions=ChatPermissions(can_send_messages=False), until_date=until,
            )
        else:
            applied = True
    except (TelegramBadRequest, TelegramForbiddenError, TelegramNotFound, TelegramRetryAfter):
        applied = False
    except TelegramAPIError:
        return f"Telegram не подтвердил результат дела №{audit_id}. Сначала проверьте статус вручную."
    if not applied:
        await db.execute(
            "UPDATE admin_audit_log SET action='rule_failed', status=? WHERE id=?",
            (STATUS_RED, audit_id),
        )
        return f"Telegram отклонил санкцию по делу №{audit_id}. Проверьте права бота и статус участника."

    if kept_mute:
        details += " · действующий мут сохранён"
    await rule_sanctions.record_case(
        db, prefix + str(audit_id),
        rule_sanctions.Case(audit_id, now.timestamp(), codes, sanction.days, decision.warned, decision.banned, stacked=True),
        f"rule_{sanction.kind}", details + evidence,
    )
    return audit_id, decision, kept_mute


_RULE_HISTORY_PAGE = 8


@moderation_router.message(command_or_alias("rulehistory"), F.chat.type.in_({"private", "group", "supergroup"}))
async def rule_history(message: Message, db: Database, settings: Settings) -> None:
    actor = message.from_user
    if not actor or actor.is_bot or message.sender_chat:
        return
    if message.chat.type != "private" and message.chat.id != settings.community_chat_id:
        return
    if not await has_permission(db, settings, actor.id, PERM_AUDIT):
        await message_error(message, "Недостаточно прав для просмотра журнала нарушений.")
        return
    args = remainder_args(message.text or message.caption or "")
    before = 9223372036854775807
    if args:
        if len(args) != 1 or not args[0].isascii() or not args[0].isdecimal() or len(args[0]) > 18:
            await message_error(message, "Напишите «Нора нарушения» или «Нора нарушения 123» для более старых дел.")
            return
        before = int(args[0])
    rows = await db.fetchall(
        """SELECT a.id, a.action, a.actor_id, a.actor_name, a.target, a.target_name,
                  a.reason, a.details, a.created_at,
                  EXISTS(SELECT 1 FROM admin_audit_log v WHERE v.action='rule_void'
                         AND v.target=a.target AND v.details=CAST(a.id AS TEXT)) AS voided
           FROM admin_audit_log a
           WHERE a.action IN ('rule_warn','rule_mute','rule_ban','rule_pending','rule_failed')
             AND a.id < ?
           ORDER BY a.id DESC LIMIT ?""",
        (before, _RULE_HISTORY_PAGE + 1),
    )
    lines = ["<b>Нарушения · журнал дел</b>"]
    labels = {"rule_warn": "Предупреждение", "rule_mute": "Мут", "rule_ban": "Бан",
              "rule_pending": "Ожидает проверки", "rule_failed": "Не применено"}
    for row in rows[:_RULE_HISTORY_PAGE]:
        state = "Отменено" if row["voided"] else labels[row["action"]]
        actor_name = html.escape(str(row["actor_name"] or row["actor_id"])[:80])
        target_name = html.escape(str(row["target_name"] or row["target"])[:80])
        reason = html.escape(str(row["reason"] or "")[:120])
        details = html.escape(str(row["details"] or "").partition("|src:")[0][:160])
        date = html.escape(str(row["created_at"])[:10])
        lines.append(
            f"<b>№{row['id']} · {state}</b> · {date}\n"
            f"Участник: {target_name} · Выдал: {actor_name}\n"
            f"{reason}\n{details}"
        )
    if not rows:
        lines.append("Дел не найдено.")
    if len(rows) > _RULE_HISTORY_PAGE:
        lines.append(f"Более ранние дела: <code>Нора нарушения {rows[_RULE_HISTORY_PAGE - 1]['id']}</code>")
    await personal_reply(message, "\n\n".join(lines), parse_mode="HTML")


@moderation_router.message(command_or_alias("rulevoid"), F.chat.type.in_({"private", "group", "supergroup"}))
async def void_rule_case(message: Message, db: Database, settings: Settings) -> None:
    actor = message.from_user
    if not await _can_use_rule_commands(message, db, settings) or actor is None:
        return
    args = remainder_args(message.text or message.caption or "")
    if not args or not args[0].isascii() or not args[0].isdecimal() or len(args[0]) > 18:
        await message_error(message, "Укажите номер дела. Пример: /rulevoid 123 ошибка в решении.")
        return
    audit_id = int(args[0])
    reason = " ".join(args[1:]).strip()
    if not reason:
        await message_error(message, "Добавьте причину отмены после номера дела.")
        return
    async with _rule_sanction_lock:
        result = await _void_rule_case(db, settings, actor, audit_id, reason)
    await personal_reply(message, result, parse_mode=None, short=True)


async def _void_rule_case(db: Database, settings: Settings, actor: User, audit_id: int, reason: str) -> str:
    row = await db.fetchone(
        "SELECT action, target, target_name FROM admin_audit_log "
        "WHERE id=? AND action IN ('rule_warn', 'rule_mute', 'rule_ban', 'rule_pending')",
        (audit_id,),
    )
    if not row:
        return "Дело с таким номером не найдено."
    target_id = int(row["target"])
    kind = row["action"].removeprefix("rule_")
    for permission in _RULE_PERMISSIONS.get(kind, (PERM_BAN,)):
        if not await has_permission(db, settings, actor.id, permission):
            return "Недостаточно прав для отмены."
    if target_id == actor.id or not await can_manage_user(db, settings, actor.id, target_id):
        return "Недостаточно прав для отмены."
    voided = await db.fetchone(
        "SELECT 1 FROM admin_audit_log WHERE action='rule_void' AND target=? AND details=?",
        (str(target_id), str(audit_id)),
    )
    if voided:
        return "Решение уже исключено из истории повторов."
    await db.log_admin_action(
        actor.id, "rule_void", str(target_id), str(audit_id), reason=reason,
        actor_name=actor.full_name, target_name=row["target_name"],
    )
    notice = f"Дело №{audit_id} исключено из истории повторов."
    if kind != "warn":
        notice += " Если санкция ещё действует, проверьте ограничения участника и снимите её в Telegram."
    return notice


@router.message(command_or_alias("warn"), F.chat.type.in_({"group", "supergroup"}))
async def warn_member(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_WARN) or not message.from_user:
        return
    target, args = await _manual_sanction_target(
        message, db, settings, bot, "Ответьте «Нора варн спам» или напишите «Нора варн @имя спам».",
    )
    if not target:
        return
    if settings.is_owner(message.from_user.id):
        duration, reason, _ = _owner_manual_sanction_args(args, "warn")
        error = None
    else:
        duration, reason, error = parse_warn_args(args)
    if error:
        await message_error(message, error)
        return
    if duration and not await has_permission(db, settings, message.from_user.id, PERM_MUTE):
        await message_error(message, "Для предупреждения с мутом нужно право «Мут».")
        return
    warnings = await db.add_warning(int(target["user_id"]))
    mute_note = ""
    if duration is not None:
        try:
            await restrict_mute(bot, message.chat.id, int(target["user_id"]), duration)
            mute_note = f" + мут {duration_label(duration)}"
        except (TelegramBadRequest, TelegramForbiddenError) as exc:
            mute_note = f" (мут не встал: {exc})"
    details = f"всего {warnings}{mute_note}"
    if message.reply_to_message and message.reply_to_message.from_user and (
        message.reply_to_message.from_user.id == target["user_id"]
    ):
        details = f"{details}|src:{message.chat.id}:{message.reply_to_message.message_id}"
    await db.log_admin_action(
        message.from_user.id,
        "warn",
        str(target["user_id"]),
        details,
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=reason,
    )
    await _sanction_details(
        message, int(target["user_id"]),
        (f"⚠️ {_target_display(target)} получает предупреждение. Всего: {warnings}."
        f"{_sanction_reason_text(reason)}{html.escape(mute_note)}"),
        public_notice=f"⚠️ {_target_display(target)} получил предупреждение.",
    )


@router.message(command_or_alias("unwarn"), F.chat.type.in_({"group", "supergroup"}))
async def unwarn_member(message: Message, db: Database, settings: Settings) -> None:
    if not await _require_perm(message, db, settings, PERM_WARN) or not message.from_user:
        return
    target, args = await _take_target(message, db, settings, "Ответьте человеку или напишите «Нора разварн @имя».")
    if not target:
        return
    warnings = await db.remove_warning(int(target["user_id"]))
    await db.log_admin_action(
        message.from_user.id,
        "unwarn",
        str(target["user_id"]),
        f"осталось {warnings}",
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=" ".join(args),
    )
    await _sanction_details(
        message, int(target["user_id"]),
        f"✅ С {_target_display(target)} снято предупреждение. Осталось: {warnings}.",
    )


@router.message(command_or_alias("purge"), F.chat.type.in_({"group", "supergroup"}))
async def purge_chat(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_PURGE) or not message.from_user:
        return
    args = remainder_args(message.text or "")
    if not args or not args[0].isdigit():
        await message_error(message, "Нужны число 2–100 и причина. Пример: /purge 50 флуд")
        return
    count = int(args[0])
    if not 2 <= count <= 100:
        await message_error(message, "Число сообщений — от 2 до 100.")
        return
    reason = " ".join(args[1:]).strip()
    if len(reason) < 2:
        await message_error(message, "После числа напишите причину — минимум два символа.")
        return
    start = max(1, message.message_id - count + 1)
    ids = list(range(start, message.message_id + 1))
    removed = await _delete_message_ids(bot, message.chat.id, ids)
    await db.log_admin_action(
        message.from_user.id,
        "purge",
        str(message.chat.id),
        f"{removed} из {count}",
        actor_name=message.from_user.full_name,
        target_name=str(message.chat.id),
        reason=reason,
    )
    await personal_reply(message, f"🧹 Удалено сообщений: {removed} · {html.escape(reason)}", short=True)


@router.message(command_or_alias("botsweep"), F.chat.type.in_({"group", "supergroup"}))
async def sweep_bot_messages(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    if not await _require_perm(message, db, settings, PERM_PURGE) or not message.from_user:
        return
    args = remainder_args(message.text or "")
    if not args or not args[0].isdigit():
        await message_error(message, "Нужны число 1–100 и причина. Пример: /botsweep 30 уборка")
        return
    count = int(args[0])
    if not 1 <= count <= 100:
        await message_error(message, "Число сообщений бота — от 1 до 100.")
        return
    reason = " ".join(args[1:]).strip()
    if len(reason) < 2:
        await message_error(message, "После числа напишите причину — минимум два символа.")
        return
    ids = await db.recent_bot_message_ids(message.chat.id, count)
    removed = await _delete_message_ids(bot, message.chat.id, ids)
    await db.forget_bot_messages(message.chat.id, ids)
    await db.log_admin_action(
        message.from_user.id,
        "botsweep",
        str(message.chat.id),
        f"{removed} из {len(ids)}",
        actor_name=message.from_user.full_name,
        target_name=str(message.chat.id),
        reason=reason,
    )
    await personal_reply(message, f"🤖 Удалено сообщений бота: {removed} · {html.escape(reason)}", short=True)


@router.message(command_or_alias("role"), F.chat.type.in_({"group", "supergroup"}))
async def change_role(message: Message, db: Database, settings: Settings) -> None:
    if not await _require_perm(message, db, settings, PERM_ROLES_ASSIGN) or not message.from_user:
        return
    target, args, _ = await resolve_command_target(message, db, after_first=True)
    if not target or len(args) != 1:
        await message_error(message, "Ответьте «Нора роль код_роли» или напишите «Нора роль @имя код_роли».")
        return
    new_role = args[0].casefold()
    role = await db.get_staff_role(new_role)
    if not role or new_role == "owner":
        names = ", ".join(item["slug"] for item in await db.list_staff_roles() if item["slug"] != "owner")
        await message_error(message, f"Неизвестная роль. Доступны: {names}")
        return
    if settings.is_owner(int(target["user_id"])) or int(target["user_id"]) == message.from_user.id:
        await message_error(message, "Эту роль нельзя изменить командой.")
        return
    if not await can_manage_user(db, settings, message.from_user.id, int(target["user_id"])):
        await message_error(message, "Нельзя менять роль равного или выше.")
        return
    actor_rank = await rank_of_user(db, settings, message.from_user.id)
    if not settings.is_owner(message.from_user.id) and int(role["rank"]) >= actor_rank:
        await message_error(message, "Нельзя выдать роль не ниже своей.")
        return
    await db.set_role(int(target["user_id"]), new_role)
    await db.log_admin_action(
        message.from_user.id,
        "role",
        str(target["user_id"]),
        str(role["name"]),
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=str(role["name"]),
    )
    await personal_reply(
        message, f"Роль {_target_display(target)}: {html.escape(str(role['name']))}.",
        parse_mode="HTML",
        short=True,
    )


async def _shop_prices(db: Database, user: dict[str, object], settings: Settings) -> dict[str, int]:
    return shop_prices_for(user, settings.restricted_reputation_threshold, await db.priced_shop_map())


async def _shop_home_text(db: Database, user: dict[str, object], settings: Settings) -> str:
    tier = reputation_tier(int(user["reputation"]), settings.restricted_reputation_threshold)
    header = shop_header_lines(await db.shop_header())
    cookie_shop = await db.cookie_shop()
    rate = cookie_rate_line(int(cookie_shop["rate_rub"])) if cookie_shop.get("enabled") else ""
    rate_line = f"{rate}\n" if rate else ""
    return (
        f"{header}🛒 <b>Магазин NORA</b>\n"
        f"{rate_line}"
        f"Баланс: <b>{user['cookies']} 🍪</b>\n"
        f"Уровень: {tier.emoji} · скидка {tier.discount}%\n\n"
        "Откройте полку — у каждого товара цена в 🍪. Покупка только после подтверждения. "
        "Категории и покупки синхронизированы с миниапкой."
    )


async def _shop_home_markup(db: Database):
    from community_bot.life import vitrine_active

    key = await db.get_bot_state("shop_featured")
    label = await db.get_bot_state("shop_featured_label")
    stock = await db.get_bot_state("shop_featured_stock")
    until = await db.get_bot_state("shop_featured_until")
    if key and not vitrine_active(stock, until):
        await db.set_bot_state("shop_featured", "")
        await db.set_bot_state("shop_featured_label", "")
        key, label = "", None
    elif key and label:
        extra = []
        if stock and stock not in {"", "0"}:
            extra.append(f"ещё {stock}")
        if until:
            try:
                extra.append("до " + datetime.fromisoformat(until).strftime("%H:%M"))
            except ValueError:
                pass
        if extra:
            label = f"{label} · {' · '.join(extra)}"
    categories = await db.list_shop_categories(enabled_only=True)
    return shop_home_keyboard(
        categories,
        featured_key=key,
        featured_label=label if key else None,
        cookie_shop=await db.cookie_shop(),
    )


@router.message(command_or_alias("shop"))
@router.message(F.chat.type == "private", F.text == "🛒 Магазин")
async def show_shop(message: Message, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    user = await register_telegram_user(db, message.from_user)
    sent = await personal_reply(
        message, await _shop_home_text(db, user, settings),
        parse_mode="HTML",
        reply_markup=await _shop_home_markup(db),
    )
    await bind_ui_owner(db, sent, message.from_user.id, "shop")


@router.callback_query(F.data == "shop:home")
async def shop_home(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.message:
        return
    user = await register_telegram_user(db, callback.from_user)
    await callback.answer()
    markup = await _shop_home_markup(db)
    await callback_reply(
        callback, await _shop_home_text(db, user, settings),
        parse_mode="HTML",
        reply_markup=markup,
        edit=True,
    )


@router.callback_query(F.data.startswith("shop:cat:"))
async def shop_category(callback: CallbackQuery, db: Database, settings: Settings) -> None:
    if not callback.data or not callback.message:
        return
    category = callback.data.rsplit(":", 1)[1]
    user = await register_telegram_user(db, callback.from_user)
    prices = await _shop_prices(db, user, settings)
    header = shop_header_lines(await db.shop_header())
    if category == "extra":
        event_title = (await db.get_bot_state("event_title")) or "текущее мероприятие"
        title = "🎟 Мероприятия"
        intro = (
            f"Сейчас: <b>{html.escape(event_title)}</b>. "
            "Скидка репутации на мероприятия не действует — цена как указано."
        )
        items: list[dict[str, object]] = []
    else:
        cat = await db.get_shop_category(category)
        if not cat or not int(cat.get("enabled") or 0):
            await callback.answer("Нет такой полки.", show_alert=True)
            return
        title = str(cat["title"])
        intro = str(cat.get("description") or "")
        items = await db.list_shop_items(category, enabled_only=True, priced_only=True)
    text = f"{header}{title}\nБаланс: <b>{user['cookies']} 🍪</b>\n\n{intro}"
    await callback.answer()
    markup = shop_category_keyboard(category, prices, items=items)
    await callback_reply(callback, text, parse_mode="HTML", reply_markup=markup, edit=True)


@router.callback_query(F.data == "shop:buy_cookies")
async def choose_cookie_pack(callback: CallbackQuery, db: Database) -> None:
    shop = await db.cookie_shop()
    if not shop.get("enabled"):
        await callback.answer("Покупка печенек временно закрыта.", show_alert=True)
        return
    await callback.answer()
    if not callback.message:
        return
    header = shop_header_lines(await db.shop_header())
    await callback_reply(
        callback, cookie_shop_member_text(shop, header),
        parse_mode="HTML",
        reply_markup=cookie_packages_keyboard(shop),
        edit=True,
    )


@router.message(command_or_alias("buycookies"))
async def buycookies_command(message: Message, db: Database) -> None:
    shop = await db.cookie_shop()
    if not shop.get("enabled"):
        await personal_reply(message, "Покупка печенек временно закрыта.")
        return
    header = shop_header_lines(await db.shop_header())
    await personal_reply(
        message, cookie_shop_member_text(shop, header),
        parse_mode="HTML",
        reply_markup=cookie_packages_keyboard(shop),
    )


@router.callback_query(F.data.startswith("cookies:sbp:"))
async def begin_sbp_purchase(callback: CallbackQuery, state: FSMContext, db: Database) -> None:
    if not callback.data or not callback.message:
        return
    shop = await db.cookie_shop()
    if not shop.get("enabled"):
        await callback.answer("Покупка печенек временно закрыта.", show_alert=True)
        return
    raw = callback.data.rsplit(":", 1)[1]
    amount = None if raw == "custom" else int(raw)
    packs = {int(item) for item in shop["packs"]}
    if amount is not None and amount not in packs:
        await callback.answer("Некорректный пакет.", show_alert=True)
        return
    if callback.message.chat.type in GROUP_TYPES:
        username = (await callback.bot.me()).username
        await callback.answer()
        if username:
            await callback_reply(
                callback, "Оплата и чек оформляются в личке с Норой.",
                reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                    InlineKeyboardButton(
                        text="Открыть оплату", url=f"https://t.me/{username}?start=sbp_{amount or 'custom'}",
                    ),
                ]]),
            )
        return
    await callback.answer()
    await open_sbp_payment(callback.message, state, db, amount)


async def open_sbp_payment(message: Message, state: FSMContext, db: Database, amount: int | None) -> None:
    if message.chat.type != "private":
        return
    shop = await db.cookie_shop()
    if amount is None and shop.get("enabled"):
        await state.set_state(CookiePurchase.amount)
        await message.answer(
            f"Сколько 🍪 купить? Введите целое число от 1 до 1 000 000. "
            f"1 🍪 = {shop['rate_rub']} ₽. Отмена /close", reply_markup=flow_reply_keyboard(),
        )
        return
    if not shop.get("enabled") or not valid_topup(amount):
        await message.answer("Этот пакет сейчас недоступен. Откройте магазин заново.")
        return
    rubles = amount * int(shop["rate_rub"])
    await state.set_state(CookiePurchase.receipt)
    await state.set_data({"amount": amount, "rubles": rubles})
    await message.answer_photo(
        photo=FSInputFile(COOKIE_PAYMENT_MESSAGE_QR),
        caption=(
            f"Вы выбрали <b>{cookies_phrase(amount, case='acc')}</b> ({amount} 🍪). "
            f"К оплате: <b>{format_rub(rubles)}</b>.\n\n"
            "Откройте СБП кнопкой или отсканируйте QR-код. Укажите точную сумму и выберите свой банк. "
            "После перевода отправьте чек следующим сообщением."
        ),
        parse_mode="HTML",
        reply_markup=sbp_payment_keyboard(COOKIE_PAYMENT_URL),
    )
    if message.chat.type == "private":
        await message.answer(
            "Чтобы отменить оплату, напишите /close или откройте меню.",
            reply_markup=flow_reply_keyboard(),
        )


@router.message(CookiePurchase.amount, F.chat.type == "private")
@router.message(CookiePurchase.correction, F.chat.type == "private")
async def receive_cookie_amount(message: Message, state: FSMContext, db: Database, settings: Settings) -> None:
    raw = "".join((message.text or "").split())
    if not raw.isascii() or not raw.isdecimal() or len(raw) > 14 or not int(raw):
        await message.answer("Введите положительное целое число. Отмена /close")
        return
    value = int(raw)
    if await state.get_state() == CookiePurchase.amount.state:
        if not valid_topup(value):
            await message.answer("Максимум 1 000 000 🍪.")
            return
        await open_sbp_payment(message, state, db, value)
        return
    if not message.from_user or not await has_permission(db, settings, message.from_user.id, PERM_PAYMENTS):
        await state.clear()
        return
    order_id = (await state.get_data())["payment_id"]
    order = await db.get_cookie_order(order_id)
    if not order or order["status"] != "pending":
        await state.clear()
        await message.answer("Заказ уже обработан.")
        return
    rate = order["rubles"] // order["amount"]
    if value % rate or not valid_topup(value // rate):
        await message.answer(f"Введите сумму, кратную {rate} ₽, до {rate * 1_000_000} ₽.")
        return
    amount = value // rate
    await state.clear()
    await message.answer(
        f"Заказ №{order_id} · ID {order['user_id']}\nПо чеку {value} ₽. Начислить {amount} 🍪 "
        f"вместо {order['amount']} 🍪?",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text=f"Начислить {amount} 🍪", callback_data=f"cookie_order:add{amount}:{order_id}"),
        ]]),
    )


@router.message(CookiePurchase.receipt)
async def receive_sbp_receipt(
    message: Message,
    state: FSMContext,
    db: Database,
    settings: Settings,
    bot: Bot,
) -> None:
    if not message.from_user:
        return
    if message.chat.type != "private":
        await state.clear()
        if message.photo or message.document:
            await delete_user_command(message, bot)
        await personal_reply(message, "Пришлите чек в личку с Норой через «Купить печеньки».", short=True)
        return
    media_type: str | None = None
    file_id: str | None = None
    if message.photo:
        media_type, file_id = "photo", message.photo[-1].file_id
    elif message.document:
        media_type, file_id = "document", message.document.file_id
    if not media_type or not file_id:
        await message.answer("Пришлите скриншот фотографией или файлом.")
        return
    data = await state.get_data()
    amount = int(data["amount"])
    rubles = int(data["rubles"])
    order_id = await db.create_cookie_order(
        message.from_user.id,
        amount,
        rubles,
        media_type,
        file_id,
    )
    await state.clear()
    await message.answer(
        f"✅ Скриншот по заказу №{order_id} получен. Платёж взят в обработку.\n"
        "После проверки администратором бот сообщит результат."
    )
    from community_bot.shop_api import notify_cookie_order

    await notify_cookie_order(bot, db, settings, order_id)


@router.callback_query(F.data.startswith("cookie_order:"))
async def review_cookie_order(
    callback: CallbackQuery, db: Database, settings: Settings, bot: Bot, state: FSMContext,
) -> None:
    if not callback.data or not callback.message:
        return
    if not await has_permission(db, settings, callback.from_user.id, PERM_PAYMENTS):
        await callback.answer("Недостаточно прав.", show_alert=True)
        return
    _, decision, raw_order_id = callback.data.split(":")
    order_id = int(raw_order_id)
    if decision == "edit":
        order = await db.get_cookie_order(order_id)
        if not order or order["status"] != "pending" or callback.message.chat.type != "private":
            await callback.answer("Заказ недоступен.", show_alert=True)
            return
        await state.set_state(CookiePurchase.correction)
        await state.set_data({"payment_id": order_id})
        await callback.answer()
        await callback.message.answer(
            f"Заказ №{order_id}. Введите полную сумму из чека в рублях. Отмена /close"
        )
        return
    amount = None
    if decision.startswith("add") and decision[3:].isdigit():
        amount = int(decision[3:])
    if decision not in ("approve", "reject") and not valid_topup(amount):
        await callback.answer("Некорректная сумма.", show_alert=True)
        return
    approved = decision != "reject"
    order = await db.review_cookie_order(order_id, callback.from_user.id, approved, amount=amount)
    if not order:
        await callback.answer("Заказ уже обработан.", show_alert=True)
        return
    await callback.answer("Оплата подтверждена." if approved else "Оплата отклонена.")
    await callback.message.edit_reply_markup(reply_markup=None)
    await db.log_admin_action(
        callback.from_user.id,
        "payment_approved" if approved else "payment_rejected",
        str(order["user_id"]),
        f"заказ №{order_id} · {order['amount']} 🍪 · {order['rubles']} ₽"
        + (f" · было {order['original_amount']} 🍪" if amount is not None else ""),
        actor_name=callback.from_user.full_name,
        reason="проверка СБП",
    )
    from community_bot.widget_notifications import Sender, send_service_notification

    if approved:
        details = f"Оплата заказа №{order_id} подтверждена. На баланс начислено {order['amount']} 🍪."
    else:
        details = f"Оплата заказа №{order_id} не подтверждена. Напишите боту «вопрос» или нажмите «Тикет»."
    await send_service_notification(
        bot, db, int(order["user_id"]), Sender(), "Статус оплаты", details, "history",
        event_key=f"payment:{order_id}",
    )


@router.callback_query(F.data.startswith("shop:"))
async def buy_shop_item(
    callback: CallbackQuery,
    state: FSMContext,
    db: Database,
    settings: Settings,
    bot: Bot,
) -> None:
    if (
        not callback.data
        or not callback.message
        or callback.data in {"shop:buy_cookies", "shop:home", "shop:close"}
        or callback.data.startswith("shop:cat:")
        or callback.data.startswith("shop:g:")
    ):
        return
    if callback.data.startswith("shop:eq:") or callback.data.startswith("shop:look:"):
        await callback.answer("Этот товар больше не продаётся.", show_alert=True)
        return
    raw = callback.data
    if raw.startswith("shop:ok:"):
        await callback.answer("Старая кнопка покупки. Откройте товар заново — списания не было.", show_alert=True)
        return
    confirmed = raw.startswith("shop:pay:")
    token = raw.removeprefix("shop:pay:") if confirmed else None
    intent = await db.get_wallet_intent(callback.from_user.id, token) if token else None
    if confirmed and not intent:
        await callback.answer("Подтверждение устарело или уже выполнено. Откройте товар заново.", show_alert=True)
        return
    item = str(intent["item"]) if intent else raw.split(":", 1)[1]
    user = await register_telegram_user(db, callback.from_user)
    prices = await _shop_prices(db, user, settings)
    if item == "event_pass":
        from community_bot.event_access import open_event_purchase

        await state.clear()
        await open_event_purchase(callback, db)
        return
    if item in {"event_pass", "support"} and not confirmed:
        tier = reputation_tier(int(user["reputation"]), settings.restricted_reputation_threshold)
        discount = item_discount(item, tier.discount)
        await state.set_state(FlexiblePurchase.amount)
        await state.set_data({"flex_item": item, "flex_discount": discount})
        label = "оплаты мероприятия" if item == "event_pass" else "поддержки развития"
        extra = (
            "Скидка репутации на мероприятия не действует."
            if item == "event_pass"
            else f"Ваша скидка уровня — {discount}%; итог бот покажет перед списанием."
        )
        await callback.answer()
        await callback_reply(
            callback, f"Введите желаемую сумму для {label} в печеньках. {extra}",
            reply_markup=flow_reply_keyboard() if callback.message.chat.type == "private" else None,
        )
        return
    catalog_item = await db.get_shop_item(item)
    if catalog_item and not int(catalog_item.get("enabled") or 0):
        await callback.answer("Товар выключен.", show_alert=True)
        return
    flexible = item in {"event_pass", "support"}
    if item not in prices and not flexible:
        await callback.answer("Товар временно недоступен.", show_alert=True)
        return
    price = int(intent["price"]) if intent else prices[item]
    if confirmed and not flexible and price != prices[item]:
        await callback.answer("Цена изменилась. Откройте товар и подтвердите новую цену.", show_alert=True)
        return
    async def show_purchase(text, **kwargs):
        await callback_reply(callback, text, edit=True, **kwargs)

    if confirmed and intent["payload"].get("gift"):
        from community_bot.routers.life import _deliver_shop

        ok, error = await _deliver_shop(
            db, settings, bot, callback.from_user.id, int(intent["target_id"]), item, price, intent_id=token,
        )
        if not ok:
            await callback.answer(error, show_alert=True)
            return
        await callback.answer("Подарок доставлен.")
        await show_purchase(
            f"🎁 Подарок «{html.escape(item_label(item))}» доставлен.\nСписано <b>{price} 🍪</b>.",
            parse_mode="HTML",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[
                [InlineKeyboardButton(text="🛒 В магазин", callback_data="shop:home")],
            ]),
        )
        return
    if item == "video_avatar":
        if not await db.feature_enabled("profile_video"):
            await callback.answer("Видео-профили временно выключены.", show_alert=True)
            return
        if await db.owns_video_avatar(callback.from_user.id):
            await callback.answer("Уже куплено. Меняйте фото и видео в профиле без доплаты.", show_alert=True)
            return
    if not confirmed:
        token = await db.create_wallet_intent(callback.from_user.id, item, price)
        label = item_label(item, str((catalog_item or {}).get("title") or ""))
        description = str((catalog_item or {}).get("description") or "").strip()
        header = shop_header_lines(await db.shop_header())
        extra = f"\n{html.escape(description)}\n" if description else ""
        await callback.answer()
        await show_purchase(
            f"{header}🛒 <b>Подтверждение покупки</b>\n"
            f"{html.escape(label)}\n"
            f"{extra}"
            f"Цена: <b>{price} 🍪</b>\n"
            f"Баланс: <b>{int(user['cookies'])} 🍪</b>\n\n"
            "Нажмите «Подтвердить», чтобы списать печеньки.",
            parse_mode="HTML",
            reply_markup=shop_confirm_keyboard(token, price),
        )
        return
    if item == "tamagotchi":
        if not await db.feature_enabled("tamagotchi"):
            await callback.answer("Питомцы временно выключены.", show_alert=True)
            return
        if await db.get_pet(callback.from_user.id, settle=False):
            await callback.answer("У вас уже есть питомец.", show_alert=True)
            return
        if int(user["cookies"]) < price:
            await callback.answer("Недостаточно печенек.", show_alert=True)
            return
        await callback.answer()
        await send_panel(
            callback.message, callback.from_user.id,
            f"Выберите питомца. Цена с вашей скидкой: {price} 🍪.",
            reply_markup=pet_species_keyboard(token),
        )
        return
    pet_items = PET_SUPPLIES
    if item in pet_items:
        kind, gain, label = pet_items[item]
        ok, error, _ = await db.purchase_pet_supply(
            callback.from_user.id, kind, gain, price, item, intent_id=token,
        )
        if not ok:
            await callback.answer(error, show_alert=True)
            return
        await callback.answer("Питомец доволен!")
        from community_bot.notify import vitrine_consumed

        await vitrine_consumed(bot, db, item)
        from community_bot.life import unlock

        await unlock(db, callback.from_user.id, "shop_first")
        fresh = await db.get_user(callback.from_user.id) or user
        await show_purchase(
            await _shop_home_text(db, fresh, settings),
            parse_mode="HTML",
            reply_markup=await _shop_home_markup(db),
        )
        return
    if item in IMMUNITY_HOURS:
        ok, error = await db.buy_item(callback.from_user.id, item, price, intent_id=token)
        if not ok:
            await callback.answer(error, show_alert=True)
            return
        hours = IMMUNITY_HOURS[item]
        from community_bot.notify import vitrine_consumed

        await vitrine_consumed(bot, db, item)
        from community_bot.life import unlock

        await unlock(db, callback.from_user.id, "shop_first")
        await callback.answer(f"Иммунитет продлён на {hours} ч.")
        fresh = await db.get_user(callback.from_user.id) or user
        await callback_reply(
            callback, await _shop_home_text(db, fresh, settings),
            parse_mode="HTML",
            reply_markup=await _shop_home_markup(db),
            edit=True,
        )
        return
    if item == "private_profile" and user.get("profile_private"):
        await callback.answer("Профиль уже скрыт.", show_alert=True)
        return
    if item == "ornate_profile" and user.get("profile_ornate"):
        await callback.answer("Кастомный профиль уже куплен.", show_alert=True)
        return
    ok, error = await db.buy_item(callback.from_user.id, item, price, intent_id=token)
    if not ok:
        await callback.answer(error, show_alert=True)
        return
    if item in {"forgive", "restore_rep"} and settings.community_chat_id:
        fresh_rep = await db.get_user(callback.from_user.id)
        value = int(fresh_rep["reputation"]) if fresh_rep else 0
        if item == "forgive" and value >= settings.restricted_reputation_threshold:
            try:
                await bot.restrict_chat_member(
                    settings.community_chat_id, callback.from_user.id, permissions=_full_permissions()
                )
            except TelegramBadRequest:
                pass
        else:
            await sync_reputation_chat_access(
                db, settings, bot, settings.community_chat_id, callback.from_user.id, value,
                allow_legacy_recovery=item == "restore_rep",
            )
    elif item in {"event_pass", "support"}:
        for owner_id in settings.owner_ids:
            await safe_send(
                bot,
                owner_id,
                f"🛒 Пользователь {user_link(callback.from_user.id, callback.from_user.full_name)} "
                f"купил: <b>{html.escape(item)}</b> за {price} 🍪.",
                parse_mode="HTML",
            )
    labels = {
        "restore_rep": "Репутация поднята в пределах доступного максимума.",
        "rep_shield": "Щит поглощает один −реп и действует до первого удара без срока.",
        "event_pass": "Заявка на проходку передана владельцу.",
        "reset_limits": "Сегодняшние лимиты лайков, репутации и скачиваний видео или музыки сброшены.",
        "forgive": "Предупреждения очищены, мут снят.",
        "support": "Спасибо за поддержку проекта!",
        "private_profile": "Профиль скрыт от чужих. Открыть снова можно кнопкой на своей карточке.",
        "ornate_profile": "Кастомное оформление профиля включено.",
        "video_avatar": "Видео-аватар открыт. Меняйте фото и видео в профиле без доплаты.",
        "season_pack": "Сезонный набор: одноразовый щит без срока и обед питомцу.",
    }
    from community_bot.notify import vitrine_consumed

    await vitrine_consumed(bot, db, item)
    from community_bot.life import unlock

    await unlock(db, callback.from_user.id, "shop_first")
    await callback.answer(labels.get(item, "Покупка выполнена."))
    fresh = await db.get_user(callback.from_user.id) or user
    await callback_reply(
        callback, await _shop_home_text(db, fresh, settings),
        parse_mode="HTML",
        reply_markup=await _shop_home_markup(db),
        edit=True,
    )


@router.message(FlexiblePurchase.amount)
async def finish_flexible_purchase(
    message: Message,
    state: FSMContext,
    db: Database,
    settings: Settings,
    bot: Bot,
) -> None:
    if not message.from_user or not message.text or not message.text.isdigit():
        await personal_reply(message, "Введите сумму целым числом печенек.")
        return
    base_amount = int(message.text)
    if not 1 <= base_amount <= 1_000_000:
        await personal_reply(message, "Сумма должна быть от 1 до 1 000 000 🍪.")
        return
    data = await state.get_data()
    item = str(data.get("flex_item") or "")
    if item not in {"event_pass", "support"}:
        await personal_reply(message, "Откройте оплату заново — списания не было.")
        return
    discount = int(data["flex_discount"])
    price = discounted_price(base_amount, discount)
    token = await db.create_wallet_intent(
        message.from_user.id, item, price, payload={"base_amount": base_amount, "discount": discount},
    )
    label = "Оплата мероприятия" if item == "event_pass" else "Поддержка развития"
    await state.clear()
    await personal_reply(
        message, f"<b>{label}</b>\nВыбрано: {base_amount} 🍪 · скидка {discount}%\n"
        f"Спишется: <b>{price} 🍪</b>. Подтвердите оплату кнопкой.",
        parse_mode="HTML", reply_markup=shop_confirm_keyboard(token, price),
    )


@router.message(ProfileEdit.video_avatar)
async def save_video_avatar(message: Message, state: FSMContext, db: Database) -> None:
    if not message.from_user or not message.video:
        await personal_reply(message, "Нужно отправить видеофайл как видео, не как документ.", short=True)
        return
    data = await state.get_data()
    if not data.get("purchase_intent"):
        await personal_reply(message, "Покупка устарела. Откройте товар заново.", short=True)
        return
    price = int(data["shop_price"])
    ok, error = await db.buy_item(
        message.from_user.id, "video_avatar", price,
        intent_id=str(data["purchase_intent"]), profile_value=message.video.file_id,
    )
    if not ok:
        await state.clear()
        await personal_reply(message, error, short=True)
        return
    await state.clear()
    await personal_reply(message, f"✅ Видео-профиль установлен. Списано {price} 🍪.", short=True)


@router.message(command_or_alias("givecookies"), F.chat.type.in_({"group", "supergroup"}))
async def admin_give_cookies(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    actor_role = await _require_perm(message, db, settings, PERM_USERS_COOKIES)
    if not actor_role or not message.from_user:
        return
    target, args, _ = await resolve_command_target(message, db)
    if not target or not args or not args[0].isdigit():
        await message_error(message, "Ответьте человеку или напишите «Нора выдать печеньки @имя 100 причина».")
        return
    if not await _can_manage_target(message.from_user.id, target, db, settings):
        await message_error(message, "Нельзя изменять баланс пользователя с равной или более высокой ролью.")
        return
    amount = int(args[0])
    reason = " ".join(args[1:])
    if amount <= 0 or amount > 1_000_000:
        await message_error(message, "Количество должно быть от 1 до 1 000 000 🍪.")
        return
    await db.add_cookies(int(target["user_id"]), amount, "admin", f"by:{message.from_user.id}")
    audit_id = await db.log_admin_action(
        message.from_user.id,
        "give_cookies",
        str(target["user_id"]),
        f"+{amount} 🍪",
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=reason,
    )
    await personal_reply(
        message, f"Начислено {amount} 🍪 пользователю {_target_display(target)}.", parse_mode="HTML", short=True,
    )
    from community_bot.widget_notifications import Sender, send_service_notification

    await send_service_notification(
        bot, db, int(target["user_id"]), Sender(), "Начисление печенек",
        f"Вам начислено {amount} 🍪.", "history", event_key=f"admin:{audit_id}", context=reason,
    )


@router.message(command_or_alias("setcookies"), F.chat.type.in_({"group", "supergroup"}))
async def admin_set_cookies(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    actor_role = await _require_perm(message, db, settings, PERM_USERS_COOKIES)
    if not actor_role or not message.from_user:
        return
    target, args, _ = await resolve_command_target(message, db)
    if not target or not args or not args[0].isdigit():
        await message_error(message, "Ответьте человеку или напишите «Нора сетпеченьки @имя 100 причина».")
        return
    if not await _can_manage_target(message.from_user.id, target, db, settings):
        await message_error(message, "Нельзя изменять баланс пользователя с равной или более высокой ролью.")
        return
    amount = int(args[0])
    reason = " ".join(args[1:])
    if amount > 1_000_000:
        await message_error(message, "Баланс не может превышать 1 000 000 🍪.")
        return
    ok, difference = await db.set_cookies(int(target["user_id"]), amount, message.from_user.id)
    if not ok:
        await message_error(message, "Не удалось изменить баланс.")
        return
    sign = "+" if difference >= 0 else ""
    audit_id = await db.log_admin_action(
        message.from_user.id,
        "set_cookies",
        str(target["user_id"]),
        f"{amount} 🍪 ({sign}{difference})",
        actor_name=message.from_user.full_name,
        target_name=person_label(target),
        reason=reason,
    )
    await personal_reply(
        message, f"Баланс {_target_display(target)} установлен: {amount} 🍪 ({sign}{difference}).",
        parse_mode="HTML",
        short=True,
    )
    if difference:
        from community_bot.widget_notifications import Sender, send_service_notification

        await send_service_notification(
            bot, db, int(target["user_id"]), Sender(), "Изменение баланса",
            f"Баланс установлен: {amount} 🍪 ({sign}{difference}).", "history",
            event_key=f"admin:{audit_id}", context=reason,
        )


@router.message(command_or_alias("freebie"), F.chat.type.in_({"group", "supergroup"}))
async def freebie_offer(message: Message, settings: Settings) -> None:
    if not settings.freebie_channel_id or not settings.freebie_channel_url:
        await message_error(message, "Бонус за подписку ещё не настроен владельцем.")
        return
    await personal_reply(
        message, "🎁 <b>Бесплатные печеньки</b>\n\n"
        "Подпишитесь на канал и нажмите «Проверить подписку». "
        "Золотой уровень получит 10 🍪, остальные — 8 🍪. Награда выдаётся один раз.",
        parse_mode="HTML",
        reply_markup=freebie_keyboard(settings.freebie_channel_url),
    )


@router.callback_query(F.data == "freebie:check", F.message.chat.type.in_({"group", "supergroup"}))
async def freebie_check(callback: CallbackQuery, db: Database, settings: Settings, bot: Bot) -> None:
    channel_id = settings.freebie_channel_id
    if not channel_id:
        await callback.answer("Проверка подписки ещё не настроена владельцем.", show_alert=True)
        return
    try:
        member = await bot.get_chat_member(channel_id, callback.from_user.id)
    except TelegramBadRequest:
        await callback.answer("Бот пока не может проверить канал. Добавьте его администратором.", show_alert=True)
        return
    if member.status not in {
        ChatMemberStatus.MEMBER,
        ChatMemberStatus.ADMINISTRATOR,
        ChatMemberStatus.CREATOR,
    }:
        await callback.answer("Подписка не найдена. Подпишитесь и попробуйте снова.", show_alert=True)
        return
    user = await register_telegram_user(db, callback.from_user)
    amount = 10 if int(user["reputation"]) >= 90 else 8
    if not await db.claim_freebie(callback.from_user.id, amount):
        await callback.answer("Вы уже получали награду за подписку.", show_alert=True)
        return
    await callback.answer(f"Начислено {amount} 🍪!", show_alert=True)
    if callback.message:
        await callback_reply(callback, f"🎁 Получено {amount} 🍪 за подписку.", short=True)


@router.message(command_or_alias("transfer"), F.chat.type.in_({"group", "supergroup"}))
async def transfer_command(message: Message, db: Database, settings: Settings) -> None:
    if not message.from_user:
        return
    target, args, _ = await resolve_command_target(message, db, after_first=True)
    if not target or not args or not args[0].isdigit():
        await message_error(message, "Ответьте «Нора перевести 100» или напишите «Нора перевести @имя 100».")
        return
    await _prepare_transfer(message, db, settings, target, int(args[0]))


async def _prepare_transfer(
    message: Message,
    db: Database,
    settings: Settings,
    target: dict[str, object],
    amount: int,
) -> None:
    assert message.from_user
    sender = await register_telegram_user(db, message.from_user)
    if int(target["user_id"]) == message.from_user.id:
        await message_error(message, "Нельзя перевести печеньки самому себе.")
        return
    if amount <= 0 or amount > int(sender["cookies"]):
        await message_error(message, f"Недостаточно печенек. Ваш баланс: {sender['cookies']} 🍪.")
        return
    percent = transfer_commission_percent(
        int(sender["reputation"]),
        settings.restricted_reputation_threshold,
    )
    received = amount * (100 - percent) // 100
    if received <= 0:
        await personal_reply(message, "После комиссии получателю ничего не останется. Увеличьте сумму.", short=True)
        return
    transfer_id = await db.create_transfer(message.from_user.id, int(target["user_id"]), amount)
    with keep_in_chat():
        from community_bot.message_widgets import transfer_card

        if message.chat.type == "private" and await transfer_card(
            message, target, amount, percent, received, transfer_keyboard(transfer_id),
        ):
            return
        await personal_reply(
            message,
            f"<b>Перевод · {amount} 🍪</b>\nПолучатель: {_target_display(target)}\n"
            f"Комиссия {percent}% (по уровню репутации), пользователь получит {received} 🍪.",
            parse_mode="HTML",
            reply_markup=transfer_keyboard(transfer_id),
        )


@router.callback_query(F.data.startswith("transfer:"))
async def confirm_transfer(callback: CallbackQuery, db: Database, settings: Settings, bot: Bot) -> None:
    if not callback.data or not callback.message:
        return
    _, decision, raw_id = callback.data.split(":")
    transfer_id = int(raw_id)
    if decision == "no":
        await db.cancel_transfer(transfer_id, callback.from_user.id)
        await callback.answer("Перевод отменён.")
        if callback.message.chat.type in GROUP_TYPES:
            await close_panel(callback.message, callback.from_user.id)
        else:
            await callback.message.edit_reply_markup(reply_markup=None)
        return
    transfer = await db.fetchone("SELECT * FROM pending_transfers WHERE id = ?", (transfer_id,))
    ok, error, received = await db.complete_transfer(
        transfer_id,
        callback.from_user.id,
        settings.restricted_reputation_threshold,
    )
    if not ok:
        await callback.answer(error, show_alert=True)
        return
    await callback.answer("Перевод выполнен.")
    await callback_reply(callback, f"✅ Перевод выполнен. Получателю зачислено {received} 🍪.", short=True)
    if callback.message.chat.type in GROUP_TYPES:
        await close_panel(callback.message, callback.from_user.id)
    else:
        await callback.message.edit_reply_markup(reply_markup=None)
    if transfer:
        from community_bot.widget_notifications import Sender, send_service_notification

        await send_service_notification(
            bot, db, int(transfer["receiver_id"]), Sender(), "Перевод печенек",
            f"Вам перевели {received} 🍪 после комиссии.", "history", event_key=f"transfer:{transfer_id}",
        )


@router.message(
    F.text, F.reply_to_message | F.text.contains("@") | F.entities | F.text.func(is_like_phrase),
    F.chat.type.in_({"group", "supergroup"}),
)
async def group_reply_actions(message: Message, db: Database, settings: Settings, bot: Bot) -> None:
    addressed = strip_command_address(message.text or "")
    amount = transfer_amount(addressed) if addressed is not None and message.reply_to_message else None
    like = like_interaction(message)
    interaction = like or targeted_phrase(message, POSITIVE_REPUTATION_PHRASES | NEGATIVE_REPUTATION_PHRASES)
    if not interaction and message.reply_to_message and reputation_delta(message.text or "") is not None:
        interaction = (message.text or "", None)
    if amount is None and interaction is None:
        if is_like_phrase(message.text or ""):
            await message_error(message, "Напиши «Лайк» ответом на сообщение участника или отправь «Нора, лайк @имя».")
            return
        raise SkipHandler
    if not message.from_user or message.from_user.is_bot or message.sender_chat:
        return
    if amount is not None:
        target = await resolve_reply_target(message, db)
        if target:
            await _prepare_transfer(message, db, settings, target, amount)
        return
    assert interaction is not None
    phrase, mention = interaction
    thread_id = message.message_thread_id if message.is_topic_message else None
    target = (
        await resolve_member_mention(db, mention) if mention is not None else await resolve_reply_target(message, db)
    )
    if not target:
        if mention is not None:
            text = "Не нашла участника по @имени. Попробуйте ответить на его сообщение."
            if like:
                await message_error(message, text)
            else:
                await send_reputation_error(
                    bot, message.chat.id, message.from_user.id, text, message_thread_id=thread_id,
                )
        return
    if like:
        if settings.community_chat_id and message.chat.id != settings.community_chat_id:
            return
        error = await _give_like(db, bot, message.from_user, target)
        if error == social_likes.ALREADY_PROFILE_LIKED:
            await _send_like_limit_notice(
                bot, message.from_user, message.chat.id, message.message_id,
                thread_id,
            )
        elif error:
            await message_error(message, error)
        else:
            await _announce_like(message, message.from_user, target)
        return
    delta = reputation_delta(phrase)
    assert delta is not None
    await _apply_chat_reputation(
        db, bot, settings, message.chat.id, message.from_user, target, delta, message.reply,
        phrase=phrase, thread_id=thread_id,
    )


async def _apply_chat_reputation(
    db, bot, settings, chat_id, user, target, delta, send, *, phrase=None, thread_id=None,
) -> bool:
    if await is_bot(db, target, getattr(bot, "id", None)):
        if phrase:
            await send_reputation_error(
                bot, chat_id, user.id, "Репутация ботов не меняется.", message_thread_id=thread_id,
            )
        return False
    actor = await register_telegram_user(db, user)
    timezone = ZoneInfo(settings.timezone)
    local_date = datetime.now(timezone).date()
    from community_bot.reputation import change_community_reputation

    ok, text, new_value, pet_line = await change_community_reputation(
        db, settings, actor, target, delta, local_date
    )
    if not ok or new_value is None:
        await send_reputation_error(bot, chat_id, user.id, text, message_thread_id=thread_id)
        return False
    access = None
    if chat_id == getattr(settings, "community_chat_id", None):
        access = await sync_reputation_chat_access(
            db, settings, bot, chat_id, int(target["user_id"]), new_value,
            allow_legacy_recovery=delta > 0,
        )
    if delta > 0:
        from community_bot.life import unlock

        await unlock(db, user.id, "first_plus")
    response = _reputation_ping(settings, target, new_value, text, pet_line)
    if phrase and (lines := _SOCIAL_LINES.get(phrase.split()[0])):
        response = choice(lines).format(
            actor=user_link(user.id, user.full_name), target=_target_display(target),
        ) + "\n" + response
    await send(response, parse_mode="HTML")
    if pet_line and "перехватил" in pet_line:
        from community_bot.notify import emit

        await send_error(bot, chat_id, int(target["user_id"]), pet_line, message_thread_id=thread_id, dismissible=True)
        await emit(bot, db, int(target["user_id"]), "pet", pet_line)
    if chat_id == getattr(settings, "community_chat_id", None):
        if new_value < settings.restricted_reputation_threshold:
            await send("🔞 Репутация ниже 50: отправка сообщений в чат ограничена.")
        elif access == "restored":
            await send("✅ Репутация снова от 50: доступ к чату восстановлен.")
    return True


@router.message_reaction(F.chat.type.in_({"group", "supergroup"}))
async def group_reaction(
    event: MessageReactionUpdated, event_update: Update, db: Database, settings: Settings, bot: Bot,
    reaction_authors: ReactionAuthors,
) -> None:
    user, chat_id = event.user, event.chat.id
    if not user or user.is_bot or chat_id != settings.community_chat_id or not event.new_reaction:
        return
    if not reaction_authors.claim_update(event_update.update_id):
        return
    added = await reaction_authors.added(event, bot)
    if not added:
        return
    target, thread = await reaction_authors.target(db, chat_id, event.message_id)
    if not target or target["user_id"] == user.id or await needs_reapplication(db, user.id):
        return
    async def send(text, **kwargs):
        return await bot.send_message(
            chat_id, text, message_thread_id=thread,
            reply_parameters=ReplyParameters(message_id=event.message_id, allow_sending_without_reply=True), **kwargs,
        )

    reaction_message = (chat_id, event.message_id)
    if "like" in added:
        error = await _give_like(db, bot, user, target, reaction_message=reaction_message)
        if error is None:
            await send(_like_notice(user, target), parse_mode="HTML")
        elif error == social_likes.ALREADY_PROFILE_LIKED:
            await _send_like_limit_notice(bot, user, chat_id, event.message_id, thread)
        else:
            await send_error(bot, chat_id, user.id, error, message_thread_id=thread)
    votes = added & {"plus", "minus"}
    if len(votes) == 1:
        vote = votes.pop()
        if await _apply_chat_reputation(
            db, bot, settings, chat_id, user, target,
            REPUTATION_UP_DELTA if vote == "plus" else REPUTATION_DOWN_DELTA, send, thread_id=thread,
        ):
            from community_bot.pet_progress import record_telegram_event

            await record_telegram_event(db, user.id, vote, (chat_id, f"reaction:{event_update.update_id}", event.date))
