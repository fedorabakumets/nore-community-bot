"""The December tournament uses paid registrations, not the cash-table wallet."""
import asyncio
import json
import logging
import secrets
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from aiohttp import web

from community_bot.poker_api import ENGINE_KEY, funds, one
from community_bot.profile_fields import profile_age

log = logging.getLogger(__name__)
TABLE_KEY = "poker_dec26:table"
STARTED_KEY = "poker_dec26:started"
ROOM_CAPACITY = 5
START_STACK = 1000
MIN_PLAYERS = 3
EVENT_DAY = "2026-12-26"
PLAYER_COMMANDS = {"poker", "timeBank", "chat", "reaction"}


def event_day():
    return datetime.now(ZoneInfo("Europe/Moscow")).date().isoformat() == EVENT_DAY


def reject(message, status=409):
    return {"error": message}, status


async def saved(conn):
    row = await one(conn, "SELECT value FROM bot_state WHERE key=?", (TABLE_KEY,))
    return json.loads(row["value"]) if row else None


async def put(conn, key, value):
    await conn.execute(
        "INSERT INTO bot_state(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, value),
    )


def placements(room, elimination):
    if (room.get("hand") or {}).get("street") != "complete":
        return []
    players = {p["id"]: p for p in room["players"]}
    remaining = [pid for pid, p in players.items() if p["stack"] > 0]
    if len(remaining) != 1:
        return []
    rank, result = 1, []
    for group in [remaining, *reversed(elimination)]:
        result.extend({"place": rank, "name": players[pid]["name"]} for pid in group)
        rank += len(group)
    return result


async def transition(conn, engine, uid, kind, body, actor, *, owner=False):
    if kind == "start" and not owner:
        return reject("Начать турнир может только организатор", 403)
    flag = await one(conn, "SELECT enabled FROM feature_flags WHERE key='games'")
    if not flag or not flag["enabled"]:
        return reject("Игры временно выключены администрацией", 403)
    ticket = await one(conn, "SELECT stack FROM poker_dec26_entries WHERE user_id=?", (uid,))
    if kind != "start" and (not ticket or ticket["stack"] != START_STACK):
        return reject("К столу допускаются только участники с оплаченным взносом", 403)
    if kind != "start":
        user = await one(conn, "SELECT profile_name,birth_date,age FROM users WHERE user_id=?", (uid,))
        if (profile_age(user or {}) or 0) < 18:
            return reject("Турнирный покер доступен с 18 лет", 403)
    state = await saved(conn)
    started = bool(state and state["started"])
    if not started and not event_day():
        return reject("Турнирный стол откроется 26 декабря по Москве", 403)
    players = state["members"] if state else {}
    uid_key = str(uid)
    member = uid_key in players
    old = state["room"] if state else None

    if kind == "start":
        if started:
            return {"started": True}, 200
        count = (await one(conn, "SELECT count(*) AS n FROM poker_dec26_entries"))["n"]
        if not MIN_PLAYERS <= count <= ROOM_CAPACITY or len(players) != count:
            return reject("Дождись всех оплативших. За одним столом должно быть от 3 до 5 игроков.")
    if kind == "state" and not member:
        return {"tournament": True, "joinable": not started and len(players) < ROOM_CAPACITY,
                "buyIn": START_STACK}, 200
    if kind == "join" and not member and (started or len(players) >= ROOM_CAPACITY):
        return reject("Посадка за турнирный стол закрыта")
    if kind == "command":
        cmd = body.get("command")
        if not member or not started or not isinstance(cmd, dict) or cmd.get("type") not in PLAYER_COMMANDS:
            return reject("Это действие на турнирном столе недоступно", 403)
    if kind not in {"state", "join", "command", "start"}:
        return reject("Это действие на турнирном столе недоступно", 403)

    entering = kind == "join" and not member
    secret = state["secret"] if state else secrets.token_hex(32)
    engine_uid = state["first"] if kind == "start" else uid_key
    engine_body = ({"commandId": secrets.token_hex(16), "expectedVersion": old["version"],
                    "command": {"type": "start"}} if kind == "start" else body if kind == "command" else None)
    if old and set(funds(old)) != set(players.values()):
        raise RuntimeError("Tournament seating mismatch")
    action = ("create" if old is None else "join") if entering else "command" if engine_body else "state"
    if entering:
        label = (user or {}).get("profile_name") or actor.get("first_name") or "Участник"
    else:
        label = ""
    result = await engine.request({
        "action": action, "uid": engine_uid, "name": label, "secret": secret,
        "code": old["code"] if old else None, "savedRoom": old, "body": engine_body,
        "buyIn": START_STACK if entering else None, "tournament": True,
        "tournamentStartedAt": state.get("started_at") if state else None,
    })
    status = result.pop("status", 200)
    new = result.pop("privateRoom", None)
    if status != 200:
        return result, status
    if not new or not result.get("snapshot") or (old and new["code"] != old["code"]):
        raise RuntimeError("Tournament engine returned unexpected room data")
    after = funds(new)
    before = funds(old) if old else {}
    if entering:
        pid = result["snapshot"]["viewerId"]
        if pid in before or after.get(pid) != START_STACK:
            raise RuntimeError("Tournament starting stack mismatch")
        players[uid_key] = pid
    if set(after) != set(players.values()) or sum(after.values()) != sum(before.values()) + entering * START_STACK:
        raise RuntimeError("Tournament chip conservation failed")
    elimination = list(state.get("elimination", [])) if state else []
    previous_hand, hand = (old or {}).get("hand") or {}, new.get("hand") or {}
    if hand.get("street") == "complete" and (
        previous_hand.get("id") != hand.get("id") or previous_hand.get("street") != "complete"
    ):
        eliminated = {pid for group in elimination for pid in group}
        out = sorted(pid for pid, stack in after.items() if stack == 0 and pid not in eliminated)
        if out:
            elimination.append(out)
    if not old or new != old or kind == "start":
        await put(conn, TABLE_KEY, json.dumps({
            "room": new, "secret": secret, "members": players,
            "first": state["first"] if state else uid_key, "started": started or kind == "start",
            "elimination": elimination,
            "started_at": int(time.time() * 1000) if kind == "start" else state.get("started_at") if state else None,
        }, separators=(",", ":")))
    if kind == "start":
        await put(conn, STARTED_KEY, "1")
        return {"started": True}, 200
    result["snapshot"].update(
        tournament=True, friendOnly=True, tournamentStarted=started, placements=placements(new, elimination),
    )
    return result, 200


async def endpoint(request):
    uid, kind = request["actor"]["id"], request.match_info.get("kind", "state")
    body = {}
    if kind == "command":
        try:
            await request.content.readexactly(4097)
        except asyncio.IncompleteReadError as error:
            try:
                body = json.loads(error.partial)
            except ValueError:
                return web.json_response({"error": "Проверь действие"}, status=400)
            if not isinstance(body, dict):
                return web.json_response({"error": "Проверь действие"}, status=400)
        else:
            return web.json_response({"error": "Слишком большой запрос"}, status=413)
    settings = request.app["settings"]
    try:
        async with request.app["db"].connect() as conn:
            await conn.execute("BEGIN IMMEDIATE")
            result, status = await transition(
                conn, request.app[ENGINE_KEY], uid, kind, body, request["actor"], owner=settings.is_owner(uid),
            )
            if status == 200:
                await conn.commit()
    except Exception:
        log.exception("Tournament room update failed")
        result, status = reject("Турнирный стол временно недоступен", 503)
    return web.json_response(result, status=status, headers={"Cache-Control": "no-store"})


def install(app):
    route = "/api/poker/tournament/table"
    app.router.add_get(route, endpoint)
    app.router.add_post(route + "/{kind:join|command|start}", endpoint)
