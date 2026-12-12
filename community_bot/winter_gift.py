"""Give each participant one courtyard gift per New Year season."""

from datetime import datetime, timedelta, timezone

from aiohttp import web

from community_bot.database import Database, utcnow

MOSCOW = timezone(timedelta(hours=3))
ACTIONS = {"star": 1, "snow": 2, "gift": 4}
ALL_ACTIONS = sum(ACTIONS.values())
GIFT_AMOUNT = 50
GREETING = "С наступающим Новым годом! 🎄 Нора дарит тебе 50 печенек 🍪"


def current_season(now: datetime) -> int | None:
    day = now.astimezone(MOSCOW).date()
    if day.month == 12 or (day.month == 11 and day.day == 30):
        return day.year
    if day.month == 1 and day.day < 15:
        return day.year - 1
    return None


async def record_action(db: Database, user_id: int, season: int, action: str) -> bool:
    key = f"winter_gift:{user_id}:{season}"
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        cursor = await conn.execute("SELECT value FROM bot_state WHERE key=?", (key,))
        row = await cursor.fetchone()
        previous = int(row["value"]) if row else 0
        progress = previous | ACTIONS[action]
        if progress == previous:
            return False
        await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (key, str(progress)),
        )
        awarded = progress == ALL_ACTIONS
        if awarded:
            now = utcnow()
            await db._add_cookies(conn, user_id, GIFT_AMOUNT, "winter_gift", str(season), now)
            await conn.execute(
                "INSERT INTO notify_inbox(user_id,channel,text,created_at,read,delivered) "
                "VALUES(?, 'winter_gift', ?, ?, 0, 1)",
                (user_id, GREETING, now),
            )
        await conn.commit()
    return awarded


async def interact(request: web.Request) -> web.Response:
    body = await request.json()
    action = body.get("action") if isinstance(body, dict) else None
    if not isinstance(action, str) or action not in ACTIONS:
        return web.json_response({"error": "Неизвестное действие во дворике"}, status=400)
    season = current_season(datetime.now(MOSCOW))
    if season is None:
        return web.json_response({"awarded": False})
    awarded = await record_action(request.app["db"], request["actor"]["id"], season, action)
    return web.json_response({"awarded": awarded})
