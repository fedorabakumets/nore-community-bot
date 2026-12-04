"""Rank contest referrals by confirmed present Telegram chat members."""
from __future__ import annotations

import asyncio
import logging
import time
from collections import Counter, defaultdict
from dataclasses import dataclass

from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramRetryAfter

_MEMBER = {ChatMemberStatus.MEMBER, ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}
CACHE_SECONDS = 30
MAX_PARALLEL = 4
BOARD_DEADLINE = 6
PAYOUT_DEADLINE = 30
logger = logging.getLogger(__name__)


@dataclass(slots=True)
class ContestRanking:
    rows: list[dict]
    verified: int
    pending: int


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


async def active_members(bot, chat_id: int, ids: set[int], *, fresh: bool = False) -> dict[int, bool]:
    """Return verified statuses only, even when the deadline interrupts a batch."""
    if not ids:
        return {}
    if not bot or not chat_id:
        logger.warning("Contest membership check lacks bot or community chat")
        return {}
    lock = getattr(bot, "_nora_referral_membership_lock", None)
    if lock is None:
        lock = bot._nora_referral_membership_lock = asyncio.Lock()
    async with lock:
        cache = _cache(bot)
        limited = asyncio.Semaphore(MAX_PARALLEL)
        checked: dict[int, bool] = {}
        failures: Counter[str] = Counter()

        async def lookup(user_id: int) -> None:
            key = chat_id, user_id
            previous = cache.get(key)
            if not fresh and previous and time.monotonic() - previous[0] < CACHE_SECONDS:
                checked[user_id] = previous[1]
                return
            async with limited:
                previous = cache.get(key)
                if not fresh and previous and time.monotonic() - previous[0] < CACHE_SECONDS:
                    checked[user_id] = previous[1]
                    return
                if time.monotonic() < getattr(bot, "_nora_referral_retry_at", 0):
                    failures["rate_limited"] += 1
                    return
                try:
                    member = await bot.get_chat_member(chat_id, user_id)
                    present = is_member(member) and not getattr(getattr(member, "user", None), "is_bot", False)
                except TelegramRetryAfter as error:
                    bot._nora_referral_retry_at = max(
                        getattr(bot, "_nora_referral_retry_at", 0), time.monotonic() + error.retry_after,
                    )
                    failures["rate_limited"] += 1
                    return
                except TelegramBadRequest as error:
                    # Only explicit non-membership is evidence of absence. An
                    # invalid/unknown user ID or inaccessible chat is not.
                    reason = error.message.casefold().replace("_", " ").removeprefix("bad request: ").strip()
                    if reason not in {"user not participant", "user is not a member of the chat"}:
                        failures[type(error).__name__] += 1
                        return
                    present = False
                except (TelegramAPIError, asyncio.TimeoutError) as error:
                    failures[type(error).__name__] += 1
                    return
                if cache.get(key) is previous:
                    note_membership(bot, chat_id, user_id, present)
                checked[user_id] = cache[key][1]

        try:
            async with asyncio.timeout(PAYOUT_DEADLINE if fresh else BOARD_DEADLINE):
                await asyncio.gather(*(lookup(user_id) for user_id in sorted(ids)))
        except TimeoutError:
            failures["deadline"] += 1

        # A membership event can arrive while a different user is still being
        # checked. Prefer it to the value collected earlier in this batch.
        for user_id in checked:
            checked[user_id] = cache[chat_id, user_id][1]
        now = time.monotonic()
        if len(checked) < len(ids) and now >= getattr(bot, "_nora_referral_log_at", 0):
            bot._nora_referral_log_at = now + 60
            logger.warning(
                "Contest membership check incomplete: %s/%s verified (%s)",
                len(checked), len(ids), dict(failures),
            )
        return checked


async def ranked_memberships(db, bot, chat_id: int, campaign: str, *, fresh: bool = False) -> ContestRanking:
    rows = await db.fetchall(
        "SELECT j.user_id, j.inviter_id, j.joined_at, l.created_at "
        "FROM referral_campaign_joins j JOIN referral_campaign_links l "
        "ON l.campaign=j.campaign AND l.user_id=j.inviter_id WHERE j.campaign=?",
        (campaign,),
    )
    ids = {int(row[key]) for row in rows for key in ("user_id", "inviter_id")}
    statuses = await active_members(bot, chat_id, ids, fresh=fresh)
    counted = defaultdict(list)
    created = {}
    for row in rows:
        entrant, inviter = int(row["user_id"]), int(row["inviter_id"])
        if statuses.get(entrant) and statuses.get(inviter):
            counted[inviter].append(row["joined_at"])
            created[inviter] = row["created_at"]
    ranking = sorted(
        ({"user_id": uid, "invites": len(joins), "first_join": min(joins)} for uid, joins in counted.items()),
        key=lambda row: (-row["invites"], row["first_join"], created[row["user_id"]], row["user_id"]),
    )
    return ContestRanking(ranking, len(statuses), len(ids) - len(statuses))
