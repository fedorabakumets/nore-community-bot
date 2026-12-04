"""Rank contest referrals by confirmed present Telegram chat members."""
from __future__ import annotations

import asyncio
import time
from collections import defaultdict

from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError, TelegramRetryAfter

_MEMBER = {ChatMemberStatus.MEMBER, ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}
CACHE_SECONDS = 30
MAX_PARALLEL = 4


class MembershipUnavailable(RuntimeError):
    """The board is unknown; do not guess the ranks or award prizes."""


def is_member(member) -> bool:
    return member.status in _MEMBER or (member.status == ChatMemberStatus.RESTRICTED and member.is_member)


def _cache(bot):
    cache = getattr(bot, "_nora_referral_membership", None)
    if cache is None:
        cache = bot._nora_referral_membership = {}
    return cache


def note_membership(bot, chat_id: int, user_id: int, present: bool) -> None:
    _cache(bot)[chat_id, user_id] = (time.monotonic(), present)


async def active_members(bot, chat_id: int, ids: set[int], *, fresh: bool = False) -> set[int]:
    if not ids:
        return set()
    if not bot or not chat_id:
        raise MembershipUnavailable
    lock = getattr(bot, "_nora_referral_membership_lock", None)
    if lock is None:
        lock = bot._nora_referral_membership_lock = asyncio.Lock()
    async with lock:
        cache = _cache(bot)
        limited = asyncio.Semaphore(MAX_PARALLEL)

        async def lookup(user_id):
            key = chat_id, user_id
            previous = cache.get(key)
            if not fresh and previous and time.monotonic() - previous[0] < CACHE_SECONDS:
                return user_id, previous[1]
            async with limited:
                previous = cache.get(key)
                if not fresh and previous and time.monotonic() - previous[0] < CACHE_SECONDS:
                    return user_id, previous[1]
                if time.monotonic() < getattr(bot, "_nora_referral_retry_at", 0):
                    return user_id, None
                try:
                    member = await bot.get_chat_member(chat_id, user_id)
                    present = is_member(member) and not getattr(getattr(member, "user", None), "is_bot", False)
                except TelegramRetryAfter as error:
                    bot._nora_referral_retry_at = max(
                        getattr(bot, "_nora_referral_retry_at", 0), time.monotonic() + error.retry_after,
                    )
                    return user_id, None
                except (TelegramAPIError, asyncio.TimeoutError):
                    return user_id, None
                if cache.get(key) is previous:
                    note_membership(bot, chat_id, user_id, present)
                return user_id, cache[key][1]

        try:
            async with asyncio.timeout(30 if fresh else 6):
                checked = dict(await asyncio.gather(*(lookup(user_id) for user_id in ids)))
        except TimeoutError as error:
            raise MembershipUnavailable from error
        if None in checked.values():
            raise MembershipUnavailable
        return {uid for uid in ids if cache[chat_id, uid][1]}


async def ranked_memberships(db, bot, chat_id: int, campaign: str, *, fresh: bool = False) -> list[dict]:
    rows = await db.fetchall(
        "SELECT j.user_id, j.inviter_id, j.joined_at, l.created_at "
        "FROM referral_campaign_joins j JOIN referral_campaign_links l "
        "ON l.campaign=j.campaign AND l.user_id=j.inviter_id WHERE j.campaign=?",
        (campaign,),
    )
    ids = {int(row[key]) for row in rows for key in ("user_id", "inviter_id")}
    members = await active_members(bot, chat_id, ids, fresh=fresh)
    counted = defaultdict(list)
    created = {}
    for row in rows:
        entrant, inviter = int(row["user_id"]), int(row["inviter_id"])
        if entrant in members and inviter in members:
            counted[inviter].append(row["joined_at"])
            created[inviter] = row["created_at"]
    return sorted(
        ({"user_id": uid, "invites": len(joins), "first_join": min(joins)} for uid, joins in counted.items()),
        key=lambda row: (-row["invites"], row["first_join"], created[row["user_id"]], row["user_id"]),
    )
