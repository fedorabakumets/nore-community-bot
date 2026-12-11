"""Read-only appearances, respecting the existing directory and avatar visibility."""

from aiohttp import web

from community_bot.community_api import _people
from community_bot.miniapp import actor
from community_bot.pet_companion import ROOM_ITEMS, room_state
from community_bot.profile_visibility import visible_fields


async def gallery(request):
    db, settings = request.app["db"], request.app["settings"]
    viewer = (await actor(request))["user_id"]
    if not await db.feature_enabled("tamagotchi"):
        return web.json_response({"items": [], "next_offset": None})
    raw_offset = request.query.get("offset", "0")
    query = request.query.get("q", "").strip()
    if not raw_offset.isdigit() or len(raw_offset) > 7 or len(query) > 48:
        raise ValueError("Некорректный поиск питомцев")
    target = request.query.get("target")
    if target is not None and (not target.isdigit() or len(target) > 16 or int(target) <= 0):
        raise ValueError("Выбери питомца")
    offset, limit = int(raw_offset), 20
    pets = {row["user_id"]: row for row in await db.fetchall(
        "SELECT p.user_id,p.name,p.species,COALESCE(d.level,1) level FROM pets p "
        "LEFT JOIN pet_development d ON d.user_id=p.user_id",
    )}
    candidates = []
    for user in await _people(db, settings, viewer, directory_mode=True):
        uid = user["user_id"]
        pet = pets.get(uid)
        if target is not None and uid != int(target):
            continue
        if uid == viewer or not pet or "avatar" not in await visible_fields(db, user, viewer):
            continue
        owner = user["profile_name"] or user["telegram_name"] or "Участник"
        if query and query.casefold() not in (owner + " " + pet["name"]).casefold():
            continue
        candidates.append((owner, pet))
    candidates.sort(key=lambda pair: (pair[0].casefold(), pair[1]["user_id"]))
    items = []
    async with db.connect() as connection:
        for owner, pet in candidates[offset:offset + limit]:
            room = await room_state(connection, pet["user_id"])
            equipped = {
                slot: item for slot, item in room.get("equipped", {}).items()
                if item in ROOM_ITEMS and ROOM_ITEMS[item][0] == slot
            }
            items.append({
                "owner": {"id": pet["user_id"], "name": owner},
                "pet": {"name": pet["name"], "species": pet["species"], "level": pet["level"],
                        "equipped": equipped},
            })
    return web.json_response({
        "items": items, "next_offset": offset + limit if offset + limit < len(candidates) else None,
    }, headers={"Cache-Control": "no-store"})
