"""Rank contest referrals by confirmed current membership in the Telegram chat."""
from __future__ import annotations

import asyncio
import logging
import time
from collections import Counter, defaultdict
from dataclasses import dataclass

from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramRetryAfter

_MEMBER = {ChatMemberStatus.MEMBER, ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}
_ABSENT = {"member not found", "user_not_participant", "user not participant", "user is not a member of the chat"}
_UNRESOLVED_USER = {"user not found", "participant id invalid", "user id invalid"}
REFRESH_SECONDS = 180
MAX_STATUS_AGE = 600
LOOKUP_TIMEOUT = 8
MAX_PARALLEL = 4
logger = logging.getLogger(__name__)


@dataclass(slots=True)
class ContestRanking:
    rows: list[dict]
    available: bool = True


class MembershipUnavailable(RuntimeError):
    """The ranking cannot be confirmed for payout."""


def is_member(member) -> bool:
    return member.status in _MEMBER or (member.status == ChatMemberStatus.RESTRICTED and member.is_member)


def _cache(bot):
    cache = getattr(bot, "_nora_referral_membership", None)
    if cache is None:
        cache = bot._nora_referral_membership = {}
    return cache


def note_membership(bot, chat_id: int, user_id: int, present: bool) -> None:
    _cache(bot)[chat_id, user_id] = (time.monotonic(), present)


def invalidate_memberships(bot) -> None:
    # Replace the cache so in-flight lookups cannot write into the new one.
    bot._nora_referral_membership = {}


async def check_memberships(db, bot, chat_id: int, ids: set[int], *, fresh: bool = False) -> dict[int, bool]:
    if not ids or not bot or not chat_id:
        return {}
    lock = getattr(bot, "_nora_referral_membership_lock", None)
    if lock is None:
        lock = bot._nora_referral_membership_lock = asyncio.Lock()

    async with lock:
        cache = _cache(bot)
        limited = asyncio.Semaphore(MAX_PARALLEL)
        checked: set[int] = set()
        failures: Counter[str] = Counter()

        async def lookup(user_id: int) -> None:
            key = chat_id, user_id
            async with limited:
                previous = cache.get(key)
                now = time.monotonic()
                if not fresh and previous and now - previous[0] < REFRESH_SECONDS:
                    checked.add(user_id)
                    return
                if now < getattr(bot, "_nora_referral_retry_at", 0):
                    failures["rate_limited"] += 1
                    return
                try:
                    async with asyncio.timeout(LOOKUP_TIMEOUT):
                        member = await bot.get_chat_member(chat_id, user_id)
                    present = is_member(member) and not getattr(getattr(member, "user", None), "is_bot", False)
                except TelegramRetryAfter as error:
                    bot._nora_referral_retry_at = max(
                        getattr(bot, "_nora_referral_retry_at", 0), time.monotonic() + error.retry_after,
                    )
                    failures["rate_limited"] += 1
                    return
                except TelegramBadRequest as error:
                    reason = error.message.casefold().removeprefix("bad request: ").strip()
                    if reason in _ABSENT:
                        # For a user ID in the community group, TDLib can report
                        # "Member not found" when it cannot serialize a left member.
                        present = False
                    elif (reason := reason.replace("_", " ")) in _UNRESOLVED_USER and db.ban_is_active(
                        await db.ban_reset_state(user_id),
                    ):
                        # The entry is created after a successful Telegram ban and released on unban.
                        present = False
                    else:
                        failures[reason if reason in _UNRESOLVED_USER else "bad_request"] += 1
                        return
                except (TelegramAPIError, TimeoutError) as error:
                    failures[type(error).__name__] += 1
                    return

                # A chat_member event delivered during the request is newer evidence.
                if cache.get(key) is previous:
                    cache[key] = (time.monotonic(), present)
                checked.add(user_id)

        await asyncio.gather(*(lookup(user_id) for user_id in sorted(ids)))
        if failures and time.monotonic() >= getattr(bot, "_nora_referral_log_at", 0):
            bot._nora_referral_log_at = time.monotonic() + 60
            logger.warning("Contest membership checks will retry: %s", dict(failures))
        if _cache(bot) is not cache:
            return {}
        return {uid: cache[chat_id, uid][1] for uid in checked}


async def _referrals(db, campaign: str, owner_ids: frozenset[int]) -> list[dict]:
    rows = await db.fetchall(
        "SELECT j.user_id, j.inviter_id, j.joined_at, l.created_at "
        "FROM referral_campaign_joins j JOIN referral_campaign_links l "
        "ON l.campaign=j.campaign AND l.user_id=j.inviter_id "
        "JOIN users u ON u.user_id=j.inviter_id "
        "WHERE j.campaign=? AND u.role NOT IN ('admin', 'owner')",
        (campaign,),
    )
    return [row for row in rows if row["inviter_id"] not in owner_ids]


def _member_ids(rows: list[dict]) -> set[int]:
    return {int(row[key]) for row in rows for key in ("user_id", "inviter_id")}


def _cached_statuses(bot, chat_id: int, ids: set[int]) -> dict[int, bool]:
    cache = _cache(bot) if bot else {}
    now = time.monotonic()
    return {
        uid: entry[1] for uid in ids
        if (entry := cache.get((chat_id, uid))) and now - entry[0] < MAX_STATUS_AGE
    }


async def refresh_memberships(db, bot, chat_id: int, campaign: str, owner_ids: frozenset[int]) -> bool:
    rows = await _referrals(db, campaign, owner_ids)
    ids = _member_ids(rows)
    await check_memberships(db, bot, chat_id, ids)
    return _rank(rows, _cached_statuses(bot, chat_id, ids)).available


async def ranked_memberships(
    db, bot, chat_id: int, campaign: str, owner_ids: frozenset[int], *, fresh: bool = False,
) -> ContestRanking:
    rows = await _referrals(db, campaign, owner_ids)
    ids = _member_ids(rows)
    if fresh:
        statuses = await check_memberships(db, bot, chat_id, ids, fresh=True)
    else:
        statuses = _cached_statuses(bot, chat_id, ids)
    return _rank(rows, statuses)


def _rank(rows: list[dict], statuses: dict[int, bool]) -> ContestRanking:
    counted = defaultdict(list)
    created = {}
    for row in rows:
        entrant, inviter = int(row["user_id"]), int(row["inviter_id"])
        guest_present, inviter_present = statuses.get(entrant), statuses.get(inviter)
        if guest_present is False or inviter_present is False:
            continue
        if guest_present is None or inviter_present is None:
            return ContestRanking([], available=False)
        counted[inviter].append(row["joined_at"])
        created[inviter] = row["created_at"]
    return ContestRanking(sorted(
        ({"user_id": uid, "invites": len(joins), "first_join": min(joins)} for uid, joins in counted.items()),
        key=lambda row: (-row["invites"], row["first_join"], created[row["user_id"]], row["user_id"]),
    ))
