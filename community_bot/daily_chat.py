from __future__ import annotations

import html
import logging
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from community_bot.bot_identity import likely_bot, marked_bots
from community_bot.morning import format_day
from community_bot.referral_standings import check_memberships

logger = logging.getLogger(__name__)


def _name(row: dict[str, object]) -> str:
    for key in ("profile_name", "telegram_name", "username"):
        value = str(row.get(key) or "").strip()
        if value:
            return value
    return "участник"


PET_REWARD = 10
FULL_MOOD_REWARD = 50


def eligible_for_daily_chat(settings, row) -> bool:
    return row["role"] not in {"owner", "admin"} and not settings.is_owner(int(row["user_id"]))


async def daily_participants(db, settings, day: str, chat_id: int) -> list[dict]:
    rows = await db.daily_message_board(day, chat_id, limit=-1)
    bots = await marked_bots(db)
    return [
        row for row in rows
        if eligible_for_daily_chat(settings, row) and str(row["user_id"]) not in bots and not likely_bot(row)
    ]


def render_daily_chat(day: date, rows: list[dict], *, award: dict | None = None) -> str:
    lines = [f"🌙 <b>Сутки · {html.escape(format_day(day))}</b>", ""]
    if not rows:
        lines.append("За сутки в чате было тихо.")
        return "\n".join(lines)
    for index, row in enumerate(rows[:10], start=1):
        count = int(row.get("messages") or 0)
        lines.append(f"{index}. {html.escape(_name(row))} — {count}")
    winner = next((row for row in rows if award and row["user_id"] == award["user_id"]), None)
    if winner is not None and award is not None:
        amount = int(award["amount"])
        lines.extend(["", f"Лидер суток — {html.escape(_name(winner))}. На баланс +{amount} 🍪."])
        if amount == PET_REWARD:
            lines.append(f"<i>При 100% настроения питомца награда была бы {FULL_MOOD_REWARD} 🍪.</i>")
    return "\n".join(lines)


async def publish_daily_chat(bot: object, db: object, settings: object, day: date) -> bool:
    from community_bot.database import Database

    if not isinstance(db, Database):
        return False
    chat_id = int(getattr(settings, "community_chat_id", 0) or 0)
    if not chat_id:
        return False
    day_key = day.isoformat()
    key = f"daily_chat:{day_key}"
    if await db.get_bot_state(key):
        return False
    candidates = await daily_participants(db, settings, day_key, chat_id)
    rows = []
    # Check the displayed ranks in batches. Don't promote someone past an unconfirmed candidate.
    for start in range(0, len(candidates), 10):
        batch = candidates[start:start + 10]
        ids = {int(row["user_id"]) for row in batch}
        members = await check_memberships(db, bot, chat_id, ids, fresh=True)
        for row in batch:
            uid = int(row["user_id"])
            if uid not in members:
                return False
            if members[uid]:
                rows.append(row)
            if len(rows) == 10:
                break
        if len(rows) == 10:
            break

    award = await db.daily_chat_award(day_key)
    if rows and award is None:
        uid = int(rows[0]["user_id"])
        pet = await db.get_pet(uid)
        amount = (FULL_MOOD_REWARD if int(pet["mood"]) >= 100 else PET_REWARD) if pet else 1
        award = await db.credit_daily_chat_once(uid, day_key, amount)
    text = render_daily_chat(day, rows, award=award)
    try:
        await bot.send_message(  # type: ignore[attr-defined]
            chat_id,
            text,
            parse_mode="HTML",
            disable_notification=True,
        )
    except Exception:
        logger.exception("Не удалось отправить сводку суток")
        return False
    await db.set_bot_state(key, day.isoformat())
    return True


def seconds_until_midnight(now: datetime) -> float:
    tz = now.tzinfo or ZoneInfo("Europe/Moscow")
    local = now.astimezone(tz)
    nxt = datetime.combine(local.date() + timedelta(days=1), datetime.min.time(), tz)
    return max(1.0, (nxt - local).total_seconds())


def due_daily_chat(now: datetime, posted_day: str | None) -> date | None:
    """Yesterday's board is due from 00:00 until 08:00, once."""
    local = now.astimezone(ZoneInfo("Europe/Moscow"))
    if local.hour >= 8:
        return None
    day = local.date() - timedelta(days=1)
    if posted_day == day.isoformat():
        return None
    return day
