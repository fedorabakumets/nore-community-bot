"""Free, invite-only chess rooms. Clients display moves; the server decides legality."""
from __future__ import annotations

import asyncio
import json
import re
import secrets
import time
from pathlib import Path

from aiohttp import web

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
TIME_CONTROLS = (0, 3, 5, 10, 15)
ENGINE = Path(__file__).with_name("chess_engine.mjs")
SCHEMA = """
CREATE TABLE IF NOT EXISTS chess_rooms (
    id TEXT PRIMARY KEY, white INTEGER NOT NULL, black INTEGER,
    fen TEXT NOT NULL, history TEXT NOT NULL DEFAULT '[]',
    version INTEGER NOT NULL DEFAULT 0, end TEXT, touched INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chess_white_recent ON chess_rooms(white,touched);
CREATE INDEX IF NOT EXISTS chess_black_recent ON chess_rooms(black,touched);
"""


def error(message, status):
    return web.json_response({"error": message}, status=status)


def now_ms():
    return time.time_ns() // 1_000_000


def clock_values(row, now):
    left = {"w": row["white_ms"], "b": row["black_ms"]}
    active = row["fen"].split()[1] if row["started_ms"] is not None and not row["end"] else None
    if active:
        left[active] = max(0, left[active] - max(0, now - row["started_ms"]))
    return left, active


async def state(conn, row, uid):
    color = "w" if row["white"] == uid else "b" if row["black"] == uid else None
    async with conn.execute(
        "SELECT user_id, COALESCE(NULLIF(profile_name,''), NULLIF(telegram_name,''), NULLIF(username,'')) name "
        "FROM users WHERE user_id IN (?,?)", (row["white"], row["black"]),
    ) as cur:
        names = {p["user_id"]: p["name"] for p in await cur.fetchall()}
    players = {side: (names.get(row[seat]) or fallback) if row[seat] is not None else None
               for side, seat, fallback in (("w", "white", "Белые"), ("b", "black", "Чёрные"))}
    left, active = clock_values(row, now_ms())
    return {
        "id": row["id"], "color": color, "ready": row["black"] is not None, "fen": row["fen"],
        "history": json.loads(row["history"]), "version": row["version"],
        "end": json.loads(row["end"]) if row["end"] else None,
        "players": players, "minutes": row["minutes"], "clock": {**left, "active": active},
    }


async def finalize_timeout(conn, row, now):
    left, side = clock_values(row, now)
    if side and left[side] <= 0:
        loser = "white_ms" if side == "w" else "black_ms"
        await conn.execute(
            f"UPDATE chess_rooms SET {loser}=0, end=?,version=version+1,touched=unixepoch() "
            "WHERE id=? AND version=? AND end IS NULL",
            (json.dumps({"reason": "timeout", "winner": "b" if side == "w" else "w"}), row["id"], row["version"]),
        )
        return await get_room(conn, row["id"])
    return row


async def start(app):
    async with app["db"].connect() as conn:
        await conn.executescript(SCHEMA)
        async with conn.execute("PRAGMA table_info(chess_rooms)") as cur:
            columns = {r["name"] for r in await cur.fetchall()}
        for name, spec in (("minutes", "INTEGER NOT NULL DEFAULT 0"), ("white_ms", "INTEGER NOT NULL DEFAULT 0"),
                           ("black_ms", "INTEGER NOT NULL DEFAULT 0"), ("started_ms", "INTEGER")):
            if name not in columns:
                await conn.execute(f"ALTER TABLE chess_rooms ADD COLUMN {name} {spec}")
        await conn.commit()
    yield


async def get_room(conn, code):
    async with conn.execute("SELECT * FROM chess_rooms WHERE id=?", (code,)) as cur:
        return await cur.fetchone()


async def games(request):
    uid = request["actor"]["id"]
    creating = request.method == "POST"
    minutes = 0
    if creating:
        body = await request.json() if request.can_read_body else {}
        minutes = body.get("minutes", 0) if isinstance(body, dict) else None
        if type(minutes) is not int or minutes not in TIME_CONTROLS:
            return error("Выбери доступное время", 400)
    async with request.app["db"].connect() as conn:
        if creating:
            await conn.execute("BEGIN IMMEDIATE")
        async with conn.execute(
            "SELECT * FROM chess_rooms WHERE (white=? OR black=?) AND end IS NULL "
            "AND touched > unixepoch()-2592000 ORDER BY touched DESC LIMIT 1", (uid, uid),
        ) as cur:
            row = await cur.fetchone()
        if row:
            row = await finalize_timeout(conn, row, now_ms())
            if row["end"]:
                row = None
        if creating and row is None:
            code = secrets.token_hex(12)
            base = minutes * 60_000
            await conn.execute(
                "INSERT INTO chess_rooms(id,white,fen,touched,minutes,white_ms,black_ms) "
                "VALUES(?,?,?,unixepoch(),?,?,?)", (code, uid, START, minutes, base, base),
            )
            row = await get_room(conn, code)
        elif creating and "minutes" in body and row["black"] is None and row["white"] == uid:
            if row["minutes"] != minutes:
                base = minutes * 60_000
                await conn.execute(
                    "UPDATE chess_rooms SET minutes=?,white_ms=?,black_ms=?,version=version+1,"
                    "touched=unixepoch() WHERE id=?", (minutes, base, base, row["id"]),
                )
                row = await get_room(conn, row["id"])
        result = await state(conn, row, uid) if row else None
        await conn.commit()
    return web.json_response({"room": result})

async def adjudicate(history, move):
    process = await asyncio.create_subprocess_exec(
        "deno", "run", "--quiet", "--no-remote", str(ENGINE),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        out, _ = await asyncio.wait_for(process.communicate(json.dumps([history, move]).encode()), 3)
    finally:
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
            await process.wait()
    if process.returncode:
        raise RuntimeError("Chess rules process failed")
    return json.loads(out)


async def room(request):
    uid = request["actor"]["id"]
    db = request.app["db"]
    code = request.match_info["code"]
    async with db.connect() as conn:
        row = await get_room(conn, code)
        if row is None:
            return error("Партия не найдена", 404)
        if uid not in (row["white"], row["black"]) and (row["black"] is not None or row["end"]):
            return error("В этой партии уже нет свободного места", 403)
        row = await finalize_timeout(conn, row, now_ms())
        await conn.commit()
        current = await state(conn, row, uid)
    if request.method == "GET":
        return web.json_response(current)
    body = await request.json()
    if not isinstance(body, dict):
        return error("Проверь действие", 400)
    action = body.get("action")
    if action == "join":
        if not current["color"]:
            async with db.connect() as conn:
                await conn.execute(
                    "UPDATE chess_rooms SET black=?,started_ms=CASE WHEN minutes>0 THEN ? END,touched=unixepoch() "
                    "WHERE id=? AND black IS NULL AND end IS NULL", (uid, now_ms(), code),
                )
                await conn.commit()
                joined = await state(conn, await get_room(conn, code), uid)
            if not joined["color"]:
                return error("Место уже занято", 409)
            return web.json_response(joined)
        return web.json_response(current)
    if current["end"] and current["end"]["reason"] == "timeout":
        return web.json_response(current)
    if not current["color"] or current["end"]:
        return error("Партия недоступна", 403)
    if action == "resign":
        end = {"reason": "resign", "winner": "b" if current["color"] == "w" else "w"}
        if not current["ready"]:
            end = {"reason": "cancel"}
        async with db.connect() as conn:
            await conn.execute("BEGIN IMMEDIATE")
            latest = await finalize_timeout(conn, await get_room(conn, code), now_ms())
            left, _ = clock_values(latest, now_ms())
            await conn.execute(
                "UPDATE chess_rooms SET end=?,white_ms=?,black_ms=?,version=version+1,touched=unixepoch() "
                "WHERE id=? AND version=? AND end IS NULL",
                (json.dumps(end), left["w"], left["b"], code, current["version"]),
            )
            await conn.commit()
            return web.json_response(await state(conn, await get_room(conn, code), uid))
    if action != "move" or not current["ready"]:
        return error("Дождись соперника", 409)
    if current["fen"].split()[1] != current["color"] or body.get("version") != current["version"]:
        return error("Позиция уже изменилась", 409)

    squares = body.get("from"), body.get("to")
    promotion = body.get("promotion")
    if (not all(isinstance(s, str) and re.fullmatch(r"[a-h][1-8]", s) for s in squares)
            or promotion not in (None, "q", "r", "b", "n")):
        return error("Некорректный ход", 400)
    move = dict(zip(("from", "to"), squares, strict=True))
    if promotion:
        move["promotion"] = promotion
    rules = request.app["chess_rules_slots"]
    if rules.locked():
        return error("Попробуй ещё раз", 503)
    try:
        async with rules:
            verdict = await adjudicate(current["history"], move)
    except (OSError, RuntimeError, TimeoutError, ValueError):
        return error("Не удалось проверить ход. Попробуй ещё раз", 503)
    if verdict.get("illegal"):
        return error("Так ходить нельзя", 422)
    history = current["history"] + [verdict["san"]]
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        now = now_ms()
        latest = await finalize_timeout(conn, await get_room(conn, code), now)
        if latest["end"] and json.loads(latest["end"])["reason"] == "timeout":
            await conn.commit()
            return web.json_response(await state(conn, latest, uid))
        left, _ = clock_values(latest, now)
        changed = await conn.execute(
            "UPDATE chess_rooms SET fen=?,history=?,end=?,white_ms=?,black_ms=?,started_ms=?,"
            "version=version+1,touched=unixepoch() WHERE id=? AND version=? AND end IS NULL",
            (verdict["fen"], json.dumps(history), json.dumps(verdict["end"]) if verdict["end"] else None,
             left["w"], left["b"], now if latest["minutes"] and not verdict["end"] else None,
             code, current["version"]),
        )
        await conn.commit()
        if changed.rowcount != 1:
            return error("Позиция уже изменилась", 409)
        return web.json_response(await state(conn, await get_room(conn, code), uid))



def register(app):
    app["chess_rules_slots"] = asyncio.Semaphore(3)
    app.cleanup_ctx.append(start)
    app.router.add_get("/api/chess", games)
    app.router.add_post("/api/chess", games)
    app.router.add_get(r"/api/chess/{code:[a-f0-9]{24}}", room)
    app.router.add_post(r"/api/chess/{code:[a-f0-9]{24}}", room)
