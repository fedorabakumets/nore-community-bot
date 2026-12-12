"""Member posts and independent reactions in the Mini App feed."""

from uuid import UUID

from aiohttp import web

from community_bot.database import utcnow
from community_bot.social_likes import increment_received

PRICE = 500
MAX_LENGTH = 600
PAGE_SIZE = 12

POSTS = """
SELECT p.id, p.author_id, p.body, p.created_at,
       COALESCE(NULLIF(u.profile_name, ''), NULLIF(u.telegram_name, ''), 'Участник') AS author,
       (SELECT COUNT(*) FROM burrow_reactions WHERE post_id=p.id AND kind='like') AS likes,
       (SELECT COUNT(*) FROM burrow_reactions WHERE post_id=p.id AND kind='dislike') AS dislikes,
       EXISTS(SELECT 1 FROM burrow_reactions WHERE post_id=p.id AND kind='like' AND user_id=:viewer) AS liked,
       EXISTS(SELECT 1 FROM burrow_reactions WHERE post_id=p.id AND kind='dislike' AND user_id=:viewer) AS disliked
FROM burrow_posts p JOIN users u ON u.user_id=p.author_id
"""


def _id(value):
    value = int(value)
    if not 0 < value < 2**63:
        raise ValueError("Некорректный номер поста")
    return value


async def _post(conn, viewer, post_id):
    row = await (await conn.execute(POSTS + "WHERE p.id=:id", {"viewer": viewer, "id": post_id})).fetchone()
    return dict(row)


async def page(db, viewer, before=None):
    rows = await db.fetchall(
        POSTS + "WHERE p.id < :before ORDER BY p.id DESC LIMIT :limit",
        {"viewer": viewer, "before": before or 2**63 - 1, "limit": PAGE_SIZE + 1},
    )
    posts = rows[:PAGE_SIZE]
    return {"posts": posts, "next": posts[-1]["id"] if len(rows) > PAGE_SIZE else None}


async def list_posts(request):
    before = request.query.get("before")
    return web.json_response(await page(
        request.app["db"], request["actor"]["id"], _id(before) if before is not None else None,
    ))


async def publish(request):
    data = await request.json()
    body = data.get("body") if isinstance(data, dict) else None
    if not isinstance(body, str) or not 1 <= len(body.strip()) <= MAX_LENGTH or "\x00" in body:
        raise ValueError(f"Напиши от 1 до {MAX_LENGTH} символов")
    body = body.strip()
    try:
        request_id = str(UUID(str(data.get("request_id"))))
    except ValueError as exc:
        raise ValueError("Некорректный запрос на публикацию") from exc
    db, uid = request.app["db"], request["actor"]["id"]
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        user = await (await conn.execute("SELECT cookies FROM users WHERE user_id=?", (uid,))).fetchone()
        existing = await (await conn.execute(
            "SELECT id, body FROM burrow_posts WHERE author_id=? AND request_id=?", (uid, request_id),
        )).fetchone()
        balance = user["cookies"]
        if existing:
            if existing["body"] != body:
                return web.json_response({"error": "Этот запрос уже использован для другого поста"}, status=409)
            post_id = existing["id"]
        else:
            if balance < PRICE:
                return web.json_response({"error": "Для публикации нужно 500 печенек"}, status=409)
            now = utcnow()
            cursor = await conn.execute(
                "INSERT INTO burrow_posts(author_id, body, request_id, created_at) VALUES (?, ?, ?, ?)",
                (uid, body, request_id, now),
            )
            post_id = cursor.lastrowid
            await db._add_cookies(conn, uid, -PRICE, "burrow_post", f"post:{post_id}", now)
            balance -= PRICE
        post = await _post(conn, uid, post_id)
        await conn.commit()
    return web.json_response({"post": post, "cookies": balance})


async def react(request):
    data = await request.json()
    kind = data.get("kind") if isinstance(data, dict) else None
    if kind not in ("like", "dislike"):
        raise ValueError("Неизвестная реакция")
    db, uid = request.app["db"], request["actor"]["id"]
    post_id = _id(request.match_info["id"])
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        post = await (await conn.execute("SELECT author_id FROM burrow_posts WHERE id=?", (post_id,))).fetchone()
        if not post:
            return web.json_response({"error": "Пост недоступен"}, status=404)
        if post["author_id"] == uid:
            return web.json_response({"error": "На свой пост нельзя поставить реакцию"}, status=403)
        inserted = await conn.execute(
            "INSERT INTO burrow_reactions(post_id, kind, user_id) VALUES (?, ?, ?) "
            "ON CONFLICT(post_id, kind, user_id) DO NOTHING",
            (post_id, kind, uid),
        )
        if inserted.rowcount and kind == "like":
            await increment_received(conn, post["author_id"])
        result = await _post(conn, uid, post_id)
        await conn.commit()
    return web.json_response({"post": result})
