"""Effective visibility for the public parts of a member profile."""

import json

from community_bot.profile_fields import PROFILE_LINKS

STATE_PREFIX = "profile_visibility:"
FIELDS = (
    "age", "bio", "avatar", "city", *(link.visibility for link in PROFILE_LINKS.values()),
    "presence", "track", "library", "music_activity", "cookies", "reputation", "gifts",
)
STATE_JOIN = f"LEFT JOIN bot_state v ON v.key='{STATE_PREFIX}' || u.user_id "


def public_sql(field):
    # The aliases are shared by the batch presence and music activity queries.
    assert field in FIELDS
    return f"(u.profile_private=0 OR COALESCE(json_extract(v.value, '$.{field}'),0)=1)"


async def public_fields(db, user):
    if not user.get("profile_private"):
        return frozenset(FIELDS)
    raw = await db.get_bot_state(STATE_PREFIX + str(user["user_id"]))
    stored = json.loads(raw) if raw else {}
    return frozenset(field for field in FIELDS if stored.get(field) is True)


async def visible_fields(db, user, viewer):
    if viewer == user["user_id"]:
        return frozenset(FIELDS)
    return await public_fields(db, user)


async def set_fields(db, uid, fields):
    if not fields or any(key not in FIELDS or type(value) is not bool for key, value in fields.items()):
        raise ValueError("Укажи настройку приватности")
    if not await db.owns_profile_privacy(uid):
        return False
    await db.execute(
        "INSERT INTO bot_state(key,value) VALUES (?,?) "
        "ON CONFLICT(key) DO UPDATE SET value=json_patch(bot_state.value,excluded.value)",
        (STATE_PREFIX + str(uid), json.dumps(fields)),
    )
    return True
