"""Free, invite-only chess rooms. Clients display moves; the server decides legality."""
from __future__ import annotations

import asyncio
import json
import re
import secrets
from pathlib import Path

from aiohttp import web

START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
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


def state(row, uid):
    color = "w" if row["white"] == uid else "b" if row["black"] == uid else None
    return {
        "id": row["id"], "color": color, "ready": row["black"] is not None, "fen": row["fen"],
        "history": json.loads(row["history"]), "version": row["version"],
        "end": json.loads(row["end"]) if row["end"] else None,
    }


async def start(app):
    async with app["db"].connect() as conn:
        await conn.executescript(SCHEMA)
        await conn.commit()
    yield


async def get_room(conn, code):
    async with conn.execute("SELECT * FROM chess_rooms WHERE id=?", (code,)) as cur:
        return await cur.fetchone()


async def games(request):
    uid = request["actor"]["id"]
    async with request.app["db"].connect() as conn:
        if request.method == "POST":
            await conn.execute("BEGIN IMMEDIATE")
            # A user cannot stockpile unfinished rooms or accidentally double-create one.
            async with conn.execute(
                "SELECT * FROM chess_rooms WHERE (white=? OR black=?) AND end IS NULL "
                "AND touched > unixepoch()-2592000 ORDER BY touched DESC LIMIT 1", (uid, uid),
            ) as cur:
                row = await cur.fetchone()
            if row is None:
                code = secrets.token_hex(12)
                await conn.execute(
                    "INSERT INTO chess_rooms(id,white,fen,touched) VALUES(?,?,?,unixepoch())", (code, uid, START),
                )
                row = await get_room(conn, code)
            await conn.commit()
        else:
            async with conn.execute(
                "SELECT * FROM chess_rooms WHERE (white=? OR black=?) AND end IS NULL "
                "AND touched > unixepoch()-2592000 ORDER BY touched DESC LIMIT 1", (uid, uid),
            ) as cur:
                row = await cur.fetchone()
    return web.json_response({"room": state(row, uid) if row else None})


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
    current = state(row, uid)
    if not current["color"] and (current["ready"] or current["end"]):
        return error("В этой партии уже нет свободного места", 403)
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
                    "UPDATE chess_rooms SET black=?,touched=unixepoch() WHERE id=? AND black IS NULL AND end IS NULL",
                    (uid, code),
                )
                await conn.commit()
                joined = state(await get_room(conn, code), uid)
            if not joined["color"]:
                return error("Место уже занято", 409)
            return web.json_response(joined)
        return web.json_response(current)
    if not current["color"] or current["end"]:
        return error("Партия недоступна", 403)
    if action == "resign":
        end = {"reason": "resign", "winner": "b" if current["color"] == "w" else "w"}
        if not current["ready"]:
            end = {"reason": "cancel"}
        async with db.connect() as conn:
            await conn.execute(
                "UPDATE chess_rooms SET end=?,version=version+1,touched=unixepoch() WHERE id=? AND end IS NULL",
                (json.dumps(end), code),
            )
            await conn.commit()
            return web.json_response(state(await get_room(conn, code), uid))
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
        changed = await conn.execute(
            "UPDATE chess_rooms SET fen=?,history=?,end=?,version=version+1,touched=unixepoch() "
            "WHERE id=? AND version=? AND end IS NULL",
            (verdict["fen"], json.dumps(history), json.dumps(verdict["end"]) if verdict["end"] else None,
             code, current["version"]),
        )
        await conn.commit()
        if changed.rowcount != 1:
            return error("Позиция уже изменилась", 409)
        return web.json_response(state(await get_room(conn, code), uid))


def register(app):
    app["chess_rules_slots"] = asyncio.Semaphore(3)
    app.cleanup_ctx.append(start)
    app.router.add_get("/api/chess", games)
    app.router.add_post("/api/chess", games)
    app.router.add_get(r"/api/chess/{code:[a-f0-9]{24}}", room)
    app.router.add_post(r"/api/chess/{code:[a-f0-9]{24}}", room)
