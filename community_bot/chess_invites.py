"""Recipient-bound chess invitations in Nora's existing game inbox."""
from __future__ import annotations

import asyncio
import html
import secrets

from aiohttp import web

from community_bot.access import miniapp_allowed
from community_bot.bot_identity import is_bot
from community_bot.friends_api import accepted_in_connection, inbox_in_connection

SCHEMA = """
CREATE TABLE IF NOT EXISTS mini_chess_invites (
    room_id TEXT NOT NULL, user_id INTEGER NOT NULL, sender_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE, notice_id INTEGER NOT NULL UNIQUE,
    created_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS mini_chess_invites_recipient ON mini_chess_invites(user_id,status);
"""
VALID = """
    SELECT i.token,i.notice_id,r.id AS room_id,COALESCE(
        NULLIF(u.profile_name,''),NULLIF(u.telegram_name,''),NULLIF(u.username,''),'Друг'
    ) AS host_name
    FROM mini_chess_invites i JOIN chess_rooms r ON r.id=i.room_id AND r.white=i.sender_id
    JOIN users u ON u.user_id=i.sender_id
    JOIN mini_friendships f ON f.low_id=MIN(i.sender_id,i.user_id)
          AND f.high_id=MAX(i.sender_id,i.user_id) AND f.status='accepted'
    WHERE i.user_id=? AND i.status='pending' AND i.created_at>unixepoch()-86400
        AND r.black IS NULL AND r.end IS NULL
        AND NOT EXISTS (
            SELECT 1 FROM mini_friend_blocks b WHERE
                (b.blocker_id=i.sender_id AND b.blocked_id=i.user_id)
                OR (b.blocker_id=i.user_id AND b.blocked_id=i.sender_id)
        )
"""


async def incoming(db, uid):
    # Narrow unit-test apps using the common cabinet handler may not register chess.
    if not await db.fetchone("SELECT 1 FROM sqlite_master WHERE name='mini_chess_invites' AND type='table'"):
        return []
    return await db.fetchall(VALID + " ORDER BY i.created_at DESC LIMIT 50", (uid,))


async def lobbies(db, uid):
    rows = [{
        "id": item["token"], "title": item["host_name"], "game": "chess", "players": 1,
        "capacity": 2, "locked": True, "stake": 0, "action": "invite",
    } for item in await incoming(db, uid)]
    if not await db.fetchone("SELECT 1 FROM sqlite_master WHERE name='chess_rooms' AND type='table'"):
        return rows
    own = await db.fetchall(
        "SELECT id,black FROM chess_rooms WHERE (white=? OR black=?) AND end IS NULL "
        "AND touched>unixepoch()-2592000 ORDER BY touched DESC LIMIT 1", (uid, uid),
    )
    return rows + [{
        "id": item["id"], "title": "Твоя партия" if item["black"] else "Ждём соперника",
        "game": "chess", "players": 2 if item["black"] else 1, "capacity": 2, "locked": True,
        "stake": 0, "action": "resume",
    } for item in own]


async def resolve(db, uid, token):
    row = await db.fetchone(VALID + " AND i.token=?", (uid, token))
    return row["room_id"] if row else None


async def invite(request):
    from community_bot.game_invitations import deliver_game_invitation

    uid, db, settings = request["actor"]["id"], request.app["db"], request.app["settings"]
    code = request.match_info["code"]
    body = await request.json()
    target = body.get("user_id") if isinstance(body, dict) else None
    if type(target) is not int or not 0 < target < (1 << 53) or target == uid:
        return web.json_response({"error": "Выбери друга из Норы"}, status=400)
    if (await is_bot(db, await db.get_user(target)) or not await miniapp_allowed(db, settings, target)
            or db.ban_is_active(await db.ban_reset_state(target))):
        return web.json_response({"error": "Другу недоступна Нора"}, status=403)
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        row = await (await conn.execute(
            "SELECT white,black,end FROM chess_rooms WHERE id=? AND touched>unixepoch()-2592000",
            (code,),
        )).fetchone()
        if not row or row["white"] != uid:
            return web.json_response({"error": "Приглашать может создатель партии"}, status=403)
        if row["black"] is not None or row["end"]:
            return web.json_response({"error": "В этой партии уже нет свободного места"}, status=409)
        if not await accepted_in_connection(conn, uid, target):
            return web.json_response({"error": "Приглашение доступно друзьям Норы"}, status=403)
        recent = await (await conn.execute(
            "SELECT 1 FROM mini_chess_invites WHERE user_id=? AND sender_id=? "
            "AND (room_id=? OR created_at>unixepoch()-60)",
            (target, uid, code),
        )).fetchone()
        if recent:
            return web.json_response({"error": "Приглашение уже отправлено"}, status=409)

        sender = await (await conn.execute(
            "SELECT COALESCE(NULLIF(profile_name,''),NULLIF(telegram_name,''),'Друг') AS name "
            "FROM users WHERE user_id=?", (uid,),
        )).fetchone()
        token = secrets.token_hex(12)
        name = html.escape(sender["name"] if sender else "Друг")
        notice_id = await inbox_in_connection(conn, target, f"{name} зовёт сыграть в шахматы.")
        await conn.execute(
            "INSERT INTO mini_chess_invites(room_id,user_id,sender_id,token,notice_id,created_at) "
            "VALUES (?,?,?,?,?,unixepoch())", (code, target, uid, token, notice_id),
        )
        await conn.commit()

    # Transaction is already committed. A Telegram outage must not lose the accepted invitation.
    bot = request.app.get("bot")
    if bot is not None:
        try:
            async with asyncio.timeout(6):
                await deliver_game_invitation(
                    bot, db, settings, "chess", code, uid, target, notice_id, entry_id=token,
                )
        except TimeoutError:
            pass
    return web.json_response({"ok": True})


async def start(app):
    async with app["db"].connect() as conn:
        await conn.executescript(SCHEMA)
        await conn.commit()
    yield


def register(app):
    app.cleanup_ctx.append(start)
    app.router.add_post(r"/api/chess/{code:[a-f0-9]{24}}/invite", invite)
