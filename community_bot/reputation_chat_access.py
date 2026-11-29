"""Synchronize Telegram chat permissions with the reputation gate.

The gate tags its own restrictions. For older users, a recovery operation can
also release legacy, untagged reputation mutes, while preserving timed/staff
mutes and pending admission checks.
"""
from __future__ import annotations

import asyncio
import logging
import re
from datetime import UTC, datetime, timedelta

from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError
from aiogram.types import ChatPermissions

from community_bot.config import Settings
from community_bot.database import Database

logger = logging.getLogger(__name__)


def _key(chat_id: int, user_id: int) -> str:
    return f"reputation_chat_mute:{chat_id}:{user_id}"


def _ban_key(chat_id: int, user_id: int) -> str:
    return f"reputation_chat_ban:{chat_id}:{user_id}"


async def _release_is_safe(db: Database, chat_id: int, user_id: int) -> bool:
    """Never bypass the captcha, re-application or recorded moderator mutes."""
    from community_bot.access import needs_reapplication

    if await needs_reapplication(db, user_id):
        return False
    if await db.fetchone(
        "SELECT 1 FROM captcha_pending WHERE chat_id=? AND user_id=?",
        (chat_id, user_id),
    ):
        return False

    # Telegram does not indicate *why* an indefinite mute was imposed.
    # Preserve an outstanding moderator mute even if the reputation mute is tagged.
    last_moderation = await db.fetchone(
        "SELECT action, details, created_at FROM admin_audit_log "
        "WHERE target=? AND (action IN ('mute', 'unmute') "
        "OR (action='warn' AND details LIKE '%+ мут%')) "
        "ORDER BY id DESC LIMIT 1",
        (str(user_id),),
    )
    if not last_moderation or last_moderation["action"] == "unmute":
        return True
    # Preserve unknown and permanent sanctions; expired timed mutes do not block recovery.
    details = (last_moderation["details"] or "").split("|", 1)[0].strip()
    if last_moderation["action"] == "warn":
        details = details.rsplit("+ мут", 1)[-1].strip()
    else:
        details = details.rsplit(" · ", 1)[-1].strip()
    duration = None
    if re.fullmatch(r"\d+[mhdw]", details):
        from community_bot.domain import parse_duration

        duration = parse_duration(details)
    elif re.fullmatch(r"\d+ (?:д|ч|мин)(?: \d+ (?:ч|мин))?", details):
        units = {"д": 1440, "ч": 60, "мин": 1}
        duration = timedelta(minutes=sum(
            int(value) * units[unit] for value, unit in re.findall(r"(\d+) (д|ч|мин)", details)
        ))
    if not duration or duration <= timedelta(0):
        return False
    try:
        created = datetime.fromisoformat(last_moderation["created_at"])
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)
    except (TypeError, ValueError):
        return False
    return created + duration <= datetime.now(UTC)


async def sync_reputation_chat_access(
    db: Database,
    settings: Settings,
    bot,
    chat_id: int,
    user_id: int,
    reputation: int,
    *,
    allow_legacy_recovery: bool = False,
) -> str | None:
    """Return 'banned'/'restricted'/'restored' or None if unchanged.

    allow_legacy_recovery is for an explicit positive-reputation event or shop
    restoration. Older reputation mutes were not tracked by this mechanism.
    """
    if not bot or not settings.community_chat_id or chat_id != settings.community_chat_id:
        return None
    key = _key(chat_id, user_id)
    restricted = reputation < settings.restricted_reputation_threshold
    owned = await db.get_bot_state(key) == "1"
    ban_key = _ban_key(chat_id, user_id)
    ban_owned = await db.get_bot_state(ban_key) == "1"
    if not restricted and not owned and not ban_owned and not allow_legacy_recovery:
        return None
    try:
        member = await bot.get_chat_member(chat_id, user_id)
        if member.status in {ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}:
            return None
        if reputation <= 0:
            # A reputation ban concerns the community chat only, never account data.
            # Do not take ownership of bans imposed by another moderator.
            if member.status == ChatMemberStatus.MEMBER or (
                member.status == ChatMemberStatus.RESTRICTED and getattr(member, "is_member", False)
            ):
                await bot.ban_chat_member(chat_id, user_id)
                await db.set_bot_state(ban_key, "1")
                if owned:
                    await db.set_bot_state(key, "0")
                return "banned"
            return None
        if ban_owned and not restricted:
            if member.status == ChatMemberStatus.KICKED:
                if db.ban_is_active(await db.ban_reset_state(user_id)) or not await _release_is_safe(db, chat_id, user_id):
                    return None
                await bot.unban_chat_member(chat_id, user_id, only_if_banned=True)
                await db.set_bot_state(ban_key, "0")
                await db.set_bot_state(key, "0")
                return "restored"
            await db.set_bot_state(ban_key, "0")
        if restricted:
            # Do not take ownership of unrelated restrictions.
            if member.status != ChatMemberStatus.MEMBER:
                return None
            await bot.restrict_chat_member(
                chat_id, user_id,
                permissions=ChatPermissions(can_send_messages=False),
            )
            await db.set_bot_state(key, "1")
            return "restricted"

        if member.status == ChatMemberStatus.RESTRICTED and getattr(member, "is_member", False):
            if not member.can_send_messages:
                until = getattr(member, "until_date", None)
                # A timed moderator mute must never disappear after +реп.
                if isinstance(until, datetime) and until > datetime.now(UTC):
                    return None
                if not await _release_is_safe(db, chat_id, user_id):
                    return None
                await bot.restrict_chat_member(
                    chat_id, user_id,
                    permissions=ChatPermissions(**dict.fromkeys(ChatPermissions.model_fields, True)),
                    use_independent_chat_permissions=True,
                )
                await db.set_bot_state(key, "0")
                return "restored"
        if owned:
            await db.set_bot_state(key, "0")
    except TelegramAPIError as error:
        logger.warning(
            "Could not sync reputation chat access for %s (%s)",
            user_id, type(error).__name__,
        )
    return None


async def recover_tagged_reputation_mutes(db: Database, settings: Settings, bot) -> None:
    """Reconcile tagged reputation sanctions without scanning all members."""
    if not settings.community_chat_id:
        return
    prefix = f"reputation_chat_mute:{settings.community_chat_id}:"
    rows = await db.fetchall(
        "SELECT u.user_id, u.reputation FROM users u JOIN bot_state s "
        "ON s.key = ? || u.user_id WHERE s.value='1' AND (u.reputation>=? OR u.reputation<=0) "
        "UNION SELECT u.user_id, u.reputation FROM users u JOIN bot_state s "
        "ON s.key = ? || u.user_id WHERE s.value='1' AND u.reputation>=?",
        (prefix, settings.restricted_reputation_threshold,
         f"reputation_chat_ban:{settings.community_chat_id}:", settings.restricted_reputation_threshold),
    )
    for row in rows:
        await sync_reputation_chat_access(
            db, settings, bot, settings.community_chat_id,
            int(row["user_id"]), int(row["reputation"]),
        )
        await asyncio.sleep(0.1)
