"""Pet room, care supplies and the owner's expedition journal."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from community_bot.command_registry import nora_enabled
from community_bot.daily_chat import FULL_MOOD_REWARD, PET_REWARD, eligible_for_daily_chat
from community_bot.expedition import parse_loot
from community_bot.pet_progress import VIDEO_DAILY_LIMIT
from community_bot.profile_limits import pet_daily_usage

ROOM_ITEMS = {
    "cushion": ("furniture", "Бархатная лежанка", "Velvet bed", 35),
    "basket": ("furniture", "Мягкое кресло", "Cozy chair", 45),
    "lamp": ("decor", "Тёплый светильник", "Warm lamp", 25),
    "fern": ("decor", "Лесное растение", "Forest plant", 20),
    "scarf": ("accessory", "Алый платок", "Scarlet scarf", 30),
    "collar": ("accessory", "Янтарный ошейник", "Amber collar", 30),
    "crown": ("accessory", "Звёздная корона", "Starlight crown", 180),
    "halo": ("accessory", "Лунная орбита", "Moon orbit", 300),
}
ROOM_ITEM_PREFIX = "pet_room:"
HISTORY_LIMIT = 20
FOREST_MARKS = ("leaf", "cone", "stone")


async def state(connection, key, default):
    cursor = await connection.execute("SELECT value FROM bot_state WHERE key=?", (key,))
    row = await cursor.fetchone()
    return json.loads(row["value"]) if row else default


async def save(connection, key, value):
    await connection.execute(
        "INSERT INTO bot_state(key,value) VALUES (?,?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, json.dumps(value, ensure_ascii=False)),
    )


async def room_state(connection, uid):
    return await state(connection, f"pet_room:{uid}", {"owned": [], "equipped": {}})


async def public_pet_appearance(connection, pet):
    """Only the public look; never personal care, inventory or expedition state."""
    room = await room_state(connection, pet["user_id"])
    equipped = {
        slot: item for slot, item in room.get("equipped", {}).items()
        if item in ROOM_ITEMS and ROOM_ITEMS[item][0] == slot
    }
    return {"name": pet["name"], "species": pet["species"], "level": pet["level"],
            "equipped": equipped}


async def finish_trip(connection, uid, until, finished_at, *, loot=None, pet_created_at=None):
    key = f"pet_trips:{uid}"
    history = await state(connection, key, [])
    history.insert(0, {
        "until": until, "finished_at": finished_at, "returned_early": loot is None,
        "amount": int(loot.amount) if loot and loot.kind == "cookies" else 0,
        "label": loot.label() if loot else None,
    })
    await save(connection, key, history[:HISTORY_LIMIT])

    # Cosmetic only; in the same transaction as the existing expedition settlement.
    if loot is not None and pet_created_at:
        key = f"pet_forest:{uid}"
        forest = await state(connection, key, {})
        if forest.get("pet_created_at") != pet_created_at:
            forest = {"pet_created_at": pet_created_at, "marks": [], "next": 0}
        index = forest["next"]
        mark = FOREST_MARKS[index]
        if mark not in forest["marks"]:
            forest["marks"].append(mark)
        forest["next"] = (index + 1) % len(FOREST_MARKS)
        forest["last"] = {"mark": mark, "finished_at": finished_at}
        await save(connection, key, forest)



async def abilities(db, settings, user, pet, today, private_access):
    if (not pet.get("enabled") or pet.get("needs_care") or pet["expedition_until"]
            or pet.get("development", {}).get("level", 0) < 2):
        return {}
    if not private_access:
        return dict.fromkeys(("ai", "speech", "video"), "admission")
    local_date = datetime.now(ZoneInfo(settings.timezone)).date()
    tier, ai_used, video_used = await pet_daily_usage(db, settings, user, local_date, today.isoformat())
    configured = settings.deepseek_api_key or settings.openrouter_api_key
    if not nora_enabled() or not configured:
        ai = "unavailable"
    elif not tier.ai_daily_requests:
        ai = "reputation"
    else:
        ai = "quota" if ai_used >= tier.ai_daily_requests else None
    speech = ai or (None if settings.groq_api_key or settings.gemini_api_key else "unavailable")
    return {"ai": ai, "speech": speech, "video": "quota" if video_used >= VIDEO_DAILY_LIMIT else None}


async def companion_data(db, settings, user, pet, *, private_access=True):
    uid = user["user_id"]
    async with db.connect() as connection:
        room = await room_state(connection, uid)
        history = await state(connection, f"pet_trips:{uid}", [])
        forest = await state(connection, f"pet_forest:{uid}", {})
    if len(history) < HISTORY_LIMIT:
        # Earlier versions kept only cookie finds in the shared ledger.
        rows = await db.fetchall(
            "SELECT amount, details, created_at FROM transactions "
            "WHERE user_id=? AND kind='pet_expedition' ORDER BY id DESC LIMIT ?",
            (uid, HISTORY_LIMIT),
        )
        recorded = {trip["finished_at"] for trip in history}
        for row in rows:
            if row["created_at"] in recorded:
                continue
            loot = parse_loot(row["details"])
            history.append({
                "finished_at": row["created_at"], "returned_early": False,
                "amount": row["amount"], "label": loot.label() if loot else None,
            })
        history.sort(key=lambda trip: trip["finished_at"], reverse=True)
    if forest.get("pet_created_at") != pet.get("created_at"):
        forest = {}
    last = forest.get("last")
    reunion = (
        last if last and history and not pet["expedition_until"]
        and not history[0]["returned_early"] and last["finished_at"] == history[0]["finished_at"]
        else None
    )
    room["catalog"] = [
        {"id": key, "slot": slot, "label": label, "en": en, "price": price, "owned": key in room["owned"],
         "premium": key in {"crown", "halo"}}
        for key, (slot, label, en, price) in ROOM_ITEMS.items()
    ]
    today = datetime.now(ZoneInfo("Europe/Moscow")).date()
    yesterday = today - timedelta(days=1)
    award = await db.daily_chat_award(yesterday.isoformat())
    return {
        "room": room,
        "history": history[:HISTORY_LIMIT],
        "forest_marks": forest.get("marks", []),
        "forest_return": reunion,
        "ability_status": await abilities(db, settings, user, pet, today, private_access),
        "daily_bonus": {
            "eligible": bool(settings.community_chat_id and eligible_for_daily_chat(settings, user)),
            "amount": FULL_MOOD_REWARD if pet["mood"] >= 100 else PET_REWARD,
            "full_mood_amount": FULL_MOOD_REWARD,
            "date": yesterday.isoformat(),
            "received": award["amount"] if award and award["user_id"] == uid else None,
        },
    }


async def prepare_room(db, uid, item_id):
    if not isinstance(item_id, str) or item_id not in ROOM_ITEMS:
        raise ValueError("Этот предмет недоступен")
    async with db.connect() as connection:
        room = await room_state(connection, uid)
    if item_id in room["owned"]:
        raise ValueError("Этот предмет уже куплен")
    _, label, _, price = ROOM_ITEMS[item_id]
    token = await db.create_wallet_intent(uid, ROOM_ITEM_PREFIX + item_id, price)
    return {"token": token, "price": price, "label": label}


async def change_room(db, uid, action, *, item_id=None, slot=None, token=None):
    from community_bot.database import utcnow

    if action == "buy":
        intent = await db.get_wallet_intent(uid, token)
        if not intent or not intent["item"].startswith(ROOM_ITEM_PREFIX):
            return False, "Покупка уже выполнена или устарела"
        item_id = intent["item"].removeprefix(ROOM_ITEM_PREFIX)
    if action not in {"buy", "equip", "remove"}:
        return False, "Неизвестное действие"
    item = ROOM_ITEMS.get(item_id) if isinstance(item_id, str) else None
    if action == "remove" and slot not in ("furniture", "decor", "accessory"):
        return False, "Выбери предмет в комнате"
    if action != "remove" and not item:
        return False, "Этот предмет недоступен"
    now = utcnow()
    async with db.connect() as connection:
        await connection.execute("BEGIN IMMEDIATE")
        cursor = await connection.execute(
            "SELECT 1 FROM pets JOIN feature_flags ON feature_flags.key='tamagotchi' "
            "WHERE pets.user_id=? AND feature_flags.enabled=1", (uid,),
        )
        if not await cursor.fetchone():
            return False, "Комната питомца сейчас недоступна"
        room = await room_state(connection, uid)
        if action == "buy":
            slot, label, _, price = item
            if item_id in room["owned"]:
                return False, "Этот предмет уже куплен"
            error = await db._consume_wallet_intent(connection, token, uid, ROOM_ITEM_PREFIX + item_id, price, uid)
            if error:
                return False, error
            cursor = await connection.execute(
                "UPDATE users SET cookies=cookies-?, updated_at=? WHERE user_id=? AND cookies>=?",
                (price, now, uid, price),
            )
            if cursor.rowcount != 1:
                return False, "Не хватает печенек"
            await connection.execute(
                "INSERT INTO transactions(user_id, amount, kind, details, created_at) VALUES (?, ?, ?, ?, ?)",
                (uid, -price, "pet_room_purchase", label, now),
            )
            room["owned"].append(item_id)
            room["equipped"][slot] = item_id
        elif action == "equip":
            if item_id not in room["owned"]:
                return False, "Сначала купи этот предмет"
            room["equipped"][item[0]] = item_id
        else:
            room["equipped"].pop(slot, None)
        await save(connection, f"pet_room:{uid}", room)
        await connection.commit()
    return True, "Оформление комнаты сохранено"
