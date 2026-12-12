"""Single-issue invite competition for NORA, independent of random cookie raffles."""
from __future__ import annotations

import asyncio
import html
import json
import logging
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from aiogram import Bot, F, Router
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramRetryAfter,
)
from aiogram.filters import Command
from aiogram.types import (
    CallbackQuery,
    ChatJoinRequest,
    ChatMemberUpdated,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputRichMessage,
    Message,
)

from community_bot.group_message_close import without_group_close
from community_bot.private_rich import standalone_rich_message, text_blocks
from community_bot.referral_standings import (
    ContestRanking,
    MembershipUnavailable,
    ranked_memberships,
    refresh_memberships,
)

logger = logging.getLogger(__name__)
router = Router(name="referral_cookie_campaign")
CAMPAIGN = "cookies-invites-2026"
ZONE = ZoneInfo("Europe/Moscow")
START = datetime(2026, 11, 22, 0, 0, tzinfo=ZONE)
END = datetime(2026, 12, 22, 0, 0, tzinfo=ZONE)
PRIZES = (1000, 500, 100)
POST_KEY = "referral_campaign:2026:post"
AWARD_KEY = "referral_campaign:2026:awarded"
FINAL_BOARD_KEY = "referral_campaign:2026:final_board"

SCHEMA = """
CREATE TABLE IF NOT EXISTS referral_campaign_links (
    campaign TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(user_id),
    invite_link TEXT NOT NULL UNIQUE,
    invite_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY(campaign, user_id)
);
CREATE TABLE IF NOT EXISTS referral_campaign_link_checks (
    campaign TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    chat_id INTEGER NOT NULL,
    invite_link TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('join_request', 'uneditable')),
    checked_at TEXT NOT NULL,
    PRIMARY KEY(campaign, user_id, chat_id),
    FOREIGN KEY(campaign, user_id) REFERENCES referral_campaign_links(campaign, user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS referral_campaign_pending (
    campaign TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    inviter_id INTEGER NOT NULL,
    requested_at TEXT NOT NULL,
    PRIMARY KEY(campaign, user_id)
);
CREATE TABLE IF NOT EXISTS referral_campaign_joins (
    campaign TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    inviter_id INTEGER NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY(campaign, user_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_campaign_joins_inviter
    ON referral_campaign_joins(campaign, inviter_id);
"""

POST_HTML = (
    "🍪 <b>КОНКУРС НА ПЕЧЕНЬКИ</b>\n"
    "Позови больше всех новых участников по своей личной ссылке и получи "
    "<b>настоящие печеньки Норы</b>: для мини-игр, кастомизации и возможностей приложения.\n\n"
    "🏆 <b>Призовые места</b>\n"
    "🥇 1 место — <b>1 000 🍪</b>\n"
    "🥈 2 место — <b>500 🍪</b>\n"
    "🥉 3 место — <b>100 🍪</b>\n\n"
    "<blockquote>Победят три участника, которые пригласят больше всего "
    "новых людей, которые останутся в чате. Рейтинг: Коммьюнити → ТОП → 🏆.</blockquote>\n\n"
    "<b>Условия</b>\n"
    "🗓 22 ноября 00:00 – 21 декабря 23:59, МСК (один месяц).\n"
    "🔗 Нажми «Получить ссылку» в этом сообщении. "
    "Персональная ссылка выдаётся <b>один раз</b>, повторно не создаётся. "
    "Ею можно пригласить сколько угодно людей.\n"
    "✅ По ссылке нужно подать заявку, последнее слово за админом Telegram. "
    "Вышедшие, забаненные, боты и повторные вступления не учитываются.\n"
    "🏅 При равенстве приглашений выше тот, кто пригласил первого раньше.\n"
    "Итоги и начисление призов — после завершения конкурса."
)


def within_window(when: datetime | None = None) -> bool:
    when = (when or datetime.now(UTC)).astimezone(ZONE)
    return START <= when < END


async def link_owner(db, invite_url: str | None) -> int | None:
    if not invite_url:
        return None
    row = await db.fetchone(
        "SELECT user_id FROM referral_campaign_links WHERE campaign=? AND invite_link=?",
        (CAMPAIGN, invite_url),
    )
    return int(row["user_id"]) if row else None


_link_locks: dict[int, asyncio.Lock] = {}


_LINK_EDIT_UNAVAILABLE = (
    "invite_hash_expired",
    "invite_hash_invalid",
    "invite_hash_revoked",
    "edit_bot_invite_forbidden",
    "invite link has expired",
    "invite link is expired",
    "invite link is revoked",
    "invite link not found",
)


async def _contest_link_status(db, chat_id: int, user_id: int, url: str) -> str | None:
    row = await db.fetchone(
        "SELECT status FROM referral_campaign_link_checks "
        "WHERE campaign=? AND user_id=? AND chat_id=? AND invite_link=?",
        (CAMPAIGN, user_id, chat_id, url),
    )
    return str(row["status"]) if row else None


async def _save_contest_link_status(connection, chat_id: int, user_id: int, url: str, status: str) -> None:
    await connection.execute(
        "INSERT INTO referral_campaign_link_checks(campaign,user_id,chat_id,invite_link,status,checked_at) "
        "VALUES(?,?,?,?,?,?) ON CONFLICT(campaign,user_id,chat_id) DO UPDATE SET "
        "invite_link=excluded.invite_link,status=excluded.status,checked_at=excluded.checked_at",
        (CAMPAIGN, user_id, chat_id, url, status, datetime.now(UTC).isoformat()),
    )


def _confirmed_join_request(invite, url: str) -> bool:
    return (
        invite.invite_link == url and invite.creates_join_request is True
        and not invite.is_revoked and not invite.is_primary
    )


async def _verify_legacy_contest_link(bot: Bot, db, chat_id: int, user_id: int, row) -> str:
    """Called under the link lock; never rotate a participant's published URL."""
    url = str(row["invite_link"])
    status = await _contest_link_status(db, chat_id, user_id, url)
    if status:
        return status
    try:
        # Bot API clears the name/expiry when omitted; carry both forward explicitly.
        invite = await bot.edit_chat_invite_link(
            chat_id, url, name=str(row["invite_name"]), expire_date=END, creates_join_request=True,
        )
    except TelegramBadRequest as error:
        if not any(marker in error.message.casefold() for marker in _LINK_EDIT_UNAVAILABLE):
            raise
        status = "uneditable"
    else:
        status = "join_request" if _confirmed_join_request(invite, url) else "uneditable"
    async with db.connect() as connection:
        await _save_contest_link_status(connection, chat_id, user_id, url, status)
        await connection.commit()
    if status == "uneditable":
        logger.warning("Contest link for participant %s could not be verified as requiring approval", user_id)
    return status


async def migrate_contest_links_on_startup(bot: Bot, db, settings, *, sleep=asyncio.sleep) -> None:
    """Convert only tracked contest links; persist verified results and retry transient refusals."""
    chat_id = settings.community_chat_id
    if not chat_id:
        return
    while datetime.now(ZONE) < END:
        rows = await db.fetchall(
            "SELECT l.user_id,l.invite_link,l.invite_name FROM referral_campaign_links l "
            "LEFT JOIN referral_campaign_link_checks c ON c.campaign=l.campaign AND c.user_id=l.user_id "
            "AND c.chat_id=? AND c.invite_link=l.invite_link "
            "WHERE l.campaign=? AND c.status IS NULL ORDER BY l.user_id",
            (chat_id, CAMPAIGN),
        )
        if not rows:
            return
        retry = False
        confirmed = uneditable = 0
        delay = 300
        for row in rows:
            if datetime.now(ZONE) >= END:
                return
            user_id = int(row["user_id"])
            try:
                lock = _link_locks.setdefault(user_id, asyncio.Lock())
                async with lock:
                    status = await _verify_legacy_contest_link(bot, db, chat_id, user_id, row)
                if status == "join_request":
                    confirmed += 1
                else:
                    uneditable += 1
            except TelegramRetryAfter as error:
                delay = max(delay, error.retry_after)
                retry = True
                break
            except TelegramForbiddenError:
                retry = True
                break
            except TelegramAPIError:
                retry = True
        pending = len(rows) - confirmed - uneditable
        logger.log(
            logging.WARNING if pending or uneditable else logging.INFO,
            "Contest invite link conversion: %s confirmed, %s uneditable, %s pending",
            confirmed, uneditable, pending,
        )
        if not retry:
            return
        await sleep(min(delay, max(0, (END - datetime.now(ZONE)).total_seconds())))


async def get_or_create_link(bot: Bot, db, settings, user_id: int) -> str:
    """One permanent personalized link per Telegram user; no replacement on repeat clicks."""
    lock = _link_locks.setdefault(user_id, asyncio.Lock())
    async with lock:
        row = await db.fetchone(
            "SELECT invite_link,invite_name FROM referral_campaign_links WHERE campaign=? AND user_id=?",
            (CAMPAIGN, user_id),
        )
        if datetime.now(ZONE) >= END:
            raise ValueError("Конкурс уже завершён.")
        if row:
            status = await _verify_legacy_contest_link(bot, db, settings.community_chat_id, user_id, row)
            if status != "join_request":
                raise ValueError(
                    "Ссылка сохранена, но Telegram не подтвердил вход по заявке. Обратись к администратору."
                )
            return str(row["invite_link"])
        name = f"NORA26-{user_id}"[:32]
        invite = await bot.create_chat_invite_link(
            settings.community_chat_id, name=name, creates_join_request=True,
            expire_date=END,
        )
        url = invite.invite_link
        try:
            if not _confirmed_join_request(invite, url):
                raise ValueError("Telegram не подтвердил вход по заявке. Попробуй позже.")
            async with db.connect() as connection:
                await connection.execute(
                    "INSERT INTO referral_campaign_links(campaign,user_id,invite_link,invite_name,created_at) "
                    "VALUES(?,?,?,?,?)",
                    (CAMPAIGN, user_id, url, name, datetime.now(UTC).isoformat()),
                )
                await _save_contest_link_status(connection, settings.community_chat_id, user_id, url, "join_request")
                await connection.commit()
        except Exception:
            # If a durable write fails, invalidate the orphan instead of silently issuing two.
            try:
                await bot.revoke_chat_invite_link(settings.community_chat_id, url)
            except TelegramAPIError:
                logger.warning("Could not revoke orphaned referral link for user %s", user_id)
            raise
        return url


async def remember_request(db, event: ChatJoinRequest) -> None:
    """Telegram may omit invite_link from a later approved ChatMemberUpdated event."""
    if not within_window(event.date):
        return
    inviter = await link_owner(db, getattr(getattr(event, "invite_link", None), "invite_link", None))
    if not inviter or inviter == event.from_user.id or event.from_user.is_bot:
        return
    await db.execute(
        "INSERT INTO referral_campaign_pending(campaign,user_id,inviter_id,requested_at) "
        "VALUES(?,?,?,?) ON CONFLICT(campaign,user_id) DO UPDATE SET "
        "inviter_id=excluded.inviter_id, requested_at=excluded.requested_at",
        (CAMPAIGN, event.from_user.id, inviter, event.date.isoformat()),
    )


async def record_join(db, event: ChatMemberUpdated) -> bool:
    """Count a verified first-time membership, once, regardless of future rejoins."""
    user = event.new_chat_member.user
    if user.is_bot or not within_window(event.date):
        return False
    event_link = getattr(getattr(event, "invite_link", None), "invite_link", None)
    inviter = await link_owner(db, event_link)
    if not inviter and not event_link:
        pending = await db.fetchone(
            "SELECT inviter_id,requested_at FROM referral_campaign_pending "
            "WHERE campaign=? AND user_id=?", (CAMPAIGN, user.id),
        )
        if pending:
            try:
                requested = datetime.fromisoformat(pending["requested_at"])
                if event.date - requested <= timedelta(days=7) and event.date >= requested:
                    inviter = int(pending["inviter_id"])
            except (TypeError, ValueError):
                pass
    if not inviter or inviter == user.id:
        return False
    # Prior membership (even before this campaign) does not earn an invitation.
    if await db.get_bot_state(f"community_join:{event.chat.id}:{user.id}"):
        return False
    prior = await db.fetchone(
        "SELECT 1 AS seen FROM user_activity WHERE user_id=? AND chat_id=? "
        "UNION SELECT 1 AS seen FROM daily_scores "
        "WHERE user_id=? AND chat_id=? AND day<? LIMIT 1",
        (user.id, event.chat.id, user.id, event.chat.id, START.date().isoformat()),
    )
    if prior:
        return False
    async with db.connect() as connection:
        await connection.execute("BEGIN IMMEDIATE")
        current = await connection.execute(
            "INSERT OR IGNORE INTO referral_campaign_joins "
            "(campaign,user_id,inviter_id,joined_at) VALUES(?,?,?,?)",
            (CAMPAIGN, user.id, inviter, event.date.isoformat()),
        )
        await connection.execute(
            "DELETE FROM referral_campaign_pending WHERE campaign=? AND user_id=?",
            (CAMPAIGN, user.id),
        )
        await connection.commit()
        return bool(current.rowcount)


async def leaderboard_status(db, bot, chat_id: int, owner_ids: frozenset[int] = frozenset()) -> ContestRanking:
    """Read the live standings or the snapshot used for final payout."""
    final = await db.get_bot_state(FINAL_BOARD_KEY)
    if final:
        return ContestRanking(json.loads(final))
    return await ranked_memberships(db, bot, chat_id, CAMPAIGN, owner_ids)


async def leaderboard(db, bot, chat_id: int, limit: int = 3) -> list[dict]:
    standings = (await leaderboard_status(db, bot, chat_id)).rows
    return standings if limit < 0 else standings[:limit]


@router.callback_query(F.data == "referral:link:2026")
async def issue_personal_link(callback: CallbackQuery, bot: Bot, db, settings) -> None:
    if not callback.from_user or not settings.community_chat_id:
        await callback.answer("Ссылки сейчас недоступны.", show_alert=True)
        return
    from community_bot.access import private_allowed
    from community_bot.helpers import effective_role

    user_id = callback.from_user.id
    if await effective_role(db, settings, user_id) in {"admin", "owner"}:
        await callback.answer("Администратор сообщества не участвует в конкурсе.", show_alert=True)
        return
    if not await private_allowed(db, settings, user_id):
        await callback.answer("Сначала заверши анкету в личке Норы.", show_alert=True)
        return
    try:
        url = await get_or_create_link(bot, db, settings, user_id)
    except ValueError as error:
        await callback.answer(str(error), show_alert=True)
        return
    except TelegramAPIError as error:
        logger.warning("Telegram could not obtain a campaign invite for user %s (%s)", user_id, type(error).__name__)
        await callback.answer("Не удалось получить ссылку. Проверь права бота на приглашения.", show_alert=True)
        return
    except Exception:
        logger.exception("Could not store an invite")
        await callback.answer("Ссылка пока недоступна, обратитесь к администрации.", show_alert=True)
        return
    try:
        with standalone_rich_message():
            await bot.send_message(
                user_id,
                "🏆 <b>Твоя ссылка конкурса НОРЫ</b>\n\n"
                f"<code>{html.escape(url)}</code>\n\n"
                "Ссылка персональная и уже закреплена за тобой. "
                "Новых ссылок не выдаём, но этой можешь приглашать сколько угодно людей. "
                "По ссылке подают заявку, вступление подтверждает администратор.\n"
                "Рейтинг: Коммьюнити → ТОП → 🏆",
                parse_mode="HTML",
            )
    except (TelegramBadRequest, TelegramForbiddenError):
        await callback.answer(
            "⚠️ Ссылка закреплена за тобой, но ЛС закрыты. Открой личный чат с ботом НОРЫ и нажми кнопку ещё раз.",
            show_alert=True,
        )
    else:
        await callback.answer(
            "⚠️ Ссылка уже закреплена за тобой и продублирована в личные сообщения Норы.",
            show_alert=True,
        )


async def publish_poster(bot: Bot, db, settings, file_id: str) -> int:
    """Post the supplied photo as Rich, then pin it; never publish twice."""
    existing = await db.get_bot_state(POST_KEY)
    if not settings.community_chat_id:
        raise ValueError("Не задан чат сообщества.")
    if datetime.now(ZONE) >= END and not existing:
        raise ValueError("Срок конкурса истёк, публиковать его нельзя.")
    if existing:
        await bot.pin_chat_message(settings.community_chat_id, int(existing), disable_notification=True)
        return int(existing)
    username = (await bot.me()).username
    if not username:
        raise ValueError("У бота нет имени Telegram.")
    rich = InputRichMessage(blocks=[
        {"type": "photo", "photo": {"type": "photo", "media": file_id}},
        *text_blocks(POST_HTML, "HTML", compact=False),
        {"type": "buttons", "align": "center", "buttons": [
            {"text": "🔗 Получить ссылку", "callback_data": "referral:link:2026", "style": "success"},
        ]},
    ])
    markup = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="НОРА", url=f"https://t.me/{username}?startapp")
    ]])
    with without_group_close():
        sent = await bot.send_rich_message(
            chat_id=settings.community_chat_id, rich_message=rich, reply_markup=markup,
        )
    await db.set_bot_state(POST_KEY, str(sent.message_id))
    try:
        await bot.pin_chat_message(settings.community_chat_id, sent.message_id, disable_notification=True)
    except TelegramAPIError:
        logger.exception("Contest posted, but bot could not pin message %s", sent.message_id)
        raise
    return sent.message_id


@router.message(F.chat.type == "private", F.photo, Command("refcontest"))
async def admin_publish_poster(message: Message, bot: Bot, db, settings) -> None:
    """One-time upload path: admin sends the exact artwork to the bot with /refcontest caption."""
    if not message.from_user or not settings.is_owner(message.from_user.id):
        return
    try:
        post_id = await publish_poster(bot, db, settings, message.photo[-1].file_id)
    except (TelegramAPIError, ValueError) as error:
        logger.exception("Could not publish referral competition")
        await message.answer(f"Не удалось опубликовать конкурс: {html.escape(str(error))}", parse_mode="HTML")
        return
    await message.answer(f"🏆 Конкурс опубликован. Сообщение №{post_id}; закреп проверяй в чате.")


async def award_finished_contest(
    bot: Bot, db, chat_id: int, owner_ids: frozenset[int] = frozenset(),
) -> list[tuple[int, int]]:
    """Atomic, idempotent payout. No reward for a zero-invite participant."""
    if datetime.now(ZONE) < END or not await db.get_bot_state(POST_KEY):
        return []
    if await db.get_bot_state(AWARD_KEY):
        return []
    ranking = await ranked_memberships(db, bot, chat_id, CAMPAIGN, owner_ids, fresh=True)
    if not ranking.available:
        raise MembershipUnavailable
    standings = ranking.rows
    async with db.connect() as connection:
        await connection.execute("BEGIN IMMEDIATE")
        exists = await (await connection.execute("SELECT 1 FROM bot_state WHERE key=?", (AWARD_KEY,))).fetchone()
        if exists:
            await connection.rollback()
            return []
        now = datetime.now(UTC).isoformat()
        awarded = []
        for rank, row in enumerate(standings[:len(PRIZES)]):
            uid, prize = int(row["user_id"]), PRIZES[rank]
            await connection.execute(
                "UPDATE users SET cookies=cookies+?, updated_at=? WHERE user_id=?",
                (prize, now, uid),
            )
            await connection.execute(
                "INSERT INTO transactions(user_id,amount,kind,details,created_at) "
                "VALUES(?,?,?,?,?)",
                (uid, prize, "referral_campaign", CAMPAIGN, now),
            )
            awarded.append((uid, prize))
        await connection.execute("INSERT INTO bot_state(key,value) VALUES(?,?)", (AWARD_KEY, now))
        await connection.execute(
            "INSERT INTO bot_state(key,value) VALUES(?,?)", (FINAL_BOARD_KEY, json.dumps(standings)),
        )
        await connection.commit()
    for uid, prize in awarded:
        try:
            with standalone_rich_message():
                await bot.send_message(uid, f"🏆 Конкурс НОРЫ завершён! Тебе начислено {prize} 🍪.")
        except TelegramAPIError:
            logger.warning("Could not DM referral winner %s", uid)
    return awarded


async def sync_contest_memberships(bot: Bot, db, settings) -> None:
    if not settings.community_chat_id:
        return
    was_available = False
    while True:
        try:
            if await db.get_bot_state(FINAL_BOARD_KEY):
                return
            available = await refresh_memberships(db, bot, settings.community_chat_id, CAMPAIGN, settings.owner_ids)
            if available and not was_available:
                logger.info("Contest leaderboard membership fully synchronized")
            was_available = available
        except Exception:
            logger.exception("Could not synchronize contest memberships")
        await asyncio.sleep(10)


async def reward_scheduler(bot: Bot, db, settings) -> None:
    while not await db.get_bot_state(AWARD_KEY):
        if datetime.now(ZONE) >= END and await db.get_bot_state(POST_KEY):
            try:
                await award_finished_contest(bot, db, settings.community_chat_id, settings.owner_ids)
            except MembershipUnavailable:
                logger.warning("Contest payout deferred: Telegram membership check unavailable")
            else:
                return
        await asyncio.sleep(300)
