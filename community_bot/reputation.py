from __future__ import annotations

from asyncio import Lock
from datetime import date
from pathlib import Path
from weakref import WeakValueDictionary

from community_bot.config import Settings
from community_bot.database import Database
from community_bot.domain import reputation_tier
from community_bot.helpers import is_immunity_active, pet_guard_reputation

_ACTOR_LOCKS: WeakValueDictionary[tuple[Path, int], Lock] = WeakValueDictionary()
_TARGET_LOCKS: WeakValueDictionary[tuple[Path, int], Lock] = WeakValueDictionary()
REPUTATION_MAX_NOTICE = "У участника уже максимальная репутация (100/100). Действие не потрачено."
REPUTATION_MIN_NOTICE = "У участника уже минимальная репутация (0/100). Действие не потрачено."
REPUTATION_BOUNDARY_NOTICES = frozenset({REPUTATION_MAX_NOTICE, REPUTATION_MIN_NOTICE})


async def change_community_reputation(
    db: Database,
    settings: Settings,
    actor: dict[str, object],
    target: dict[str, object],
    delta: int,
    local_date: date,
) -> tuple[bool, str, int | None, str | None]:
    lock = _ACTOR_LOCKS.setdefault((db.path, int(actor["user_id"])), Lock())
    target_lock = _TARGET_LOCKS.setdefault((db.path, int(target["user_id"])), Lock())
    async with lock, target_lock:
        # Different voters may have resolved the same target before a previous vote.
        fresh = await db.get_user(int(target["user_id"]))
        if fresh is None:
            return False, "Пользователь не найден.", None, None
        return await _change_reputation(db, settings, actor, fresh, delta, local_date)


async def _change_reputation(db, settings, actor, target, delta, local_date):
    actor_id = int(actor["user_id"])
    target_id = int(target["user_id"])
    if actor_id == target_id:
        return False, "Нельзя менять репутацию самому себе.", None, None
    if delta == 0:
        return False, "Нет изменения репутации.", None, None
    current = int(target["reputation"])
    if delta > 0 and current >= 100:
        return False, REPUTATION_MAX_NOTICE, None, None
    if delta < 0 and current <= 0:
        return False, REPUTATION_MIN_NOTICE, None, None
    # A final partial vote reaches the boundary without overshooting it.
    delta = min(delta, 100 - current) if delta > 0 else max(delta, -current)
    tier = reputation_tier(int(actor["reputation"]), settings.restricted_reputation_threshold)
    if tier.daily_actions == 0:
        return False, "Ваш уровень репутации не позволяет влиять на других участников.", None, None
    if delta < 0 and not tier.can_minus:
        return False, "Бронза может только поддержать (+реп). Минус доступен с серебра.", None, None
    used = await db.reputation_actions_today(actor_id, local_date)
    if used >= tier.daily_actions:
        return False, f"Дневной лимит исчерпан: {tier.daily_actions} действий.", None, None
    if await db.reputation_actions_today_for_target(actor_id, target_id, local_date) >= 10:
        return False, "Этого человека можно отметить не более 10 раз в день.", None, None
    if delta < 0 and is_immunity_active(target.get("hate_immunity_until")):
        return False, "У пользователя действует иммунитет от понижения репутации.", None, None
    applied = delta
    extra: str | None = None
    if delta < 0 and await db.consume_hate_shield(target_id):
        applied = 0
        extra = "🛡 Щит поглотил один −реп и исчез."
    else:
        applied, extra = await pet_guard_reputation(db, target_id, delta, local_date)
    new_value = await db.apply_reputation(actor_id, target_id, applied, local_date)
    if applied == 0:
        text = f"Репутация не изменилась, сейчас {new_value}."
    else:
        sign = "+" if applied > 0 else ""
        text = f"Репутация изменена на {sign}{applied}, теперь {new_value}."
        from community_bot.profile_fill import profile_is_complete, reputation_cap

        if applied > 0 and new_value <= int(target["reputation"]) and not profile_is_complete(target):
            extra = ((extra + "\n") if extra else "") + (
                f"Карточка не на 100% — репутацию нельзя поднять выше {reputation_cap(target)} (бронза)."
            )
        elif applied > 0 and new_value < int(target["reputation"]) + applied and not profile_is_complete(target):
            extra = ((extra + "\n") if extra else "") + (
                "Упёрлись в потолок бронзы: сначала заполните профиль на 100%."
            )
    return True, text, new_value, extra
