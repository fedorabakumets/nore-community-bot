"""Own pet, wallet and notification controls, sharing the Telegram ledger and rules."""

from __future__ import annotations

from datetime import UTC, datetime

from aiohttp import web

from community_bot.domain import ai_limits_text, transfer_commission_percent
from community_bot.economy import (
    HISTORY_FILTERS,
    LOAN_DAYS,
    LOAN_PRINCIPAL,
    describe_transactions,
    loan_interest_percent,
    loan_repay_amount,
)
from community_bot.miniapp import actor
from community_bot.pet_care import MIN_PET_NEEDS, care_error, needs_care
from community_bot.pet_companion import change_room, prepare_room
from community_bot.pet_progress import CONSUMABLES, dashboard, redeem
from community_bot.pets_talk import SPECIES
from community_bot.rsvp import event_lock
from community_bot.shop_api import recipient
from community_bot.shop_text import plain_shop_text


def result(ok, message, **extra):
    return web.json_response({"ok": ok, "message": message, **extra}, status=200 if ok else 409)


async def wallet_data(db, settings, user):
    percent = loan_interest_percent(user["reputation"], settings.restricted_reputation_threshold)
    loan = await db.get_active_loan(user["user_id"])
    return {
        "active": {k: loan[k] for k in ("principal", "due_amount", "due_at")} if loan else None,
        "principal": LOAN_PRINCIPAL,
        "days": LOAN_DAYS,
        "interest_percent": percent,
        "repay_amount": loan_repay_amount(LOAN_PRINCIPAL, percent),
        "available": not loan and not user["cookie_debt"],
        "transfer_percent": transfer_commission_percent(user["reputation"], settings.restricted_reputation_threshold),
    }


async def pet_data(db, user, *, development=False):
    from community_bot.expedition import ExpeditionLoot, parse_loot

    pet = await db.get_pet(user["user_id"])
    if not pet:
        return None
    raw_loot = pet.get("expedition_loot")
    loot = ExpeditionLoot.from_mapping(raw_loot) if isinstance(raw_loot, dict) else parse_loot(raw_loot)
    value = {
        k: pet.get(k)
        for k in (
            "name",
            "species",
            "hunger",
            "thirst",
            "mood",
            "sleeping",
            "food_units",
            "water_units",
            "expedition_until",
            "created_at",
            "guard_used_on",
        )
    }
    value.update(
        emoji=SPECIES.get(pet["species"], ("🐾",))[0],
        species_label=SPECIES.get(pet["species"], ("", "питомец"))[1],
        last_find=loot.label() if loot and not pet["expedition_until"] else None,
        enabled=await db.feature_enabled("tamagotchi"),
        needs_care=needs_care(pet),
        min_needs=MIN_PET_NEEDS,
    )
    if development:
        from community_bot.expedition import EXPEDITION_DURATION
        from community_bot.shop_catalog import PET_SUPPLIES

        progress = await dashboard(db, user["user_id"])
        if progress is None:  # The pet can be removed by moderation during the request.
            return None
        progress["rules"].update(
            expedition_hours=int(EXPEDITION_DURATION.total_seconds() // 3600),
            ai_limits=ai_limits_text(),
            meal_gain=PET_SUPPLIES["pet_meal"][1], drink_gain=PET_SUPPLIES["pet_drink"][1],
        )
        value["development"] = progress
        value["stroke_ready_at"] = await db.pet_stroke_ready_at(user["user_id"])
    return value


async def pet_prepare(request):
    user, db = await actor(request), request.app["db"]
    body = await request.json()
    action = body.get("action") if isinstance(body, dict) else None
    actions = {"food", "water", "all", "expedition", "return", "rename"} | {f"reward:{kind}" for kind in CONSUMABLES}
    if not isinstance(action, str) or action not in actions:
        raise ValueError("Это действие питомца сейчас недоступно")
    if action != "return" and not await db.feature_enabled("tamagotchi"):
        raise ValueError("Это действие питомца сейчас недоступно")
    pet = await db.get_pet(user["user_id"])
    if not pet:
        raise ValueError("Сначала заведи питомца в магазине")
    if action in {"rename", "expedition"}:
        error = care_error(pet)
        if error:
            raise ValueError(error)
    payload = {"action": action}
    if action == "return":
        until = body.get("expedition_until")
        if not until or until != pet["expedition_until"]:
            raise ValueError("Этот поход уже закончился. Обнови карточку питомца")
        payload["expedition_until"] = until
    if action == "rename":
        name = body.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 24:
            raise ValueError("Имя питомца: от 1 до 24 символов")
        payload["name"] = name.strip()
    token = await db.create_wallet_intent(user["user_id"], "pet_action", 1, payload=payload)
    return web.json_response({"token": token})


async def pet_action(request):
    user, db = await actor(request), request.app["db"]
    body = await request.json()
    token = body.get("token") if isinstance(body, dict) else None
    if not isinstance(token, str):
        raise ValueError("Открой действие питомца заново")
    async with event_lock(db, "cabinet:" + token):
        intent = await db.get_wallet_intent(user["user_id"], token)
        if not intent or intent["item"] != "pet_action":
            return result(False, "Действие уже выполнено или устарело")
        action = intent["payload"]["action"]
        if action == "return":
            return result(*(await db.cancel_expedition(
                user["user_id"], intent["payload"]["expedition_until"], intent_id=token,
            )))
        if action.startswith("reward:") and action[7:] in CONSUMABLES:
            gains = {}
            ok, message = await redeem(db, user["user_id"], action[7:], token, gains=gains)
            return result(ok, message, **({"care_gain": gains} if ok else {}))
        if action == "expedition":
            ok, message, _ = await db.start_expedition(
                user["user_id"], request.app["settings"].timezone, intent_id=token
            )
            if ok:
                from community_bot.life import unlock

                await unlock(db, user["user_id"], "expedition")
            return result(ok, "Питомец отправился в поход на 24 часа!" if ok else message)
        if action in {"food", "water", "all"}:
            gains = {}
            ok, message, _ = await db.use_pet_supply(user["user_id"], action, intent_id=token, gains=gains)
            return result(ok, "Питомец доволен!" if ok else message, **({"care_gain": gains} if ok else {}))
        if action == "rename":
            pet = await db.get_pet(user["user_id"])
            if not pet:
                return result(False, "Сначала заведи питомца в магазине")
            error = care_error(pet)
            if error:
                return result(False, error)
            async with db.connect() as connection:
                await connection.execute("BEGIN IMMEDIATE")
                error = await db._consume_wallet_intent(
                    connection, token, user["user_id"], "pet_action", 1, user["user_id"]
                )
                if error:
                    await connection.rollback()
                    return result(False, error)
                cursor = await connection.execute(
                    "UPDATE pets SET name=?,updated_at=? WHERE user_id=? "
                    "AND hunger>=50 AND thirst>=50",
                    (intent["payload"]["name"], datetime.now(UTC).isoformat(), user["user_id"]),
                )
                if cursor.rowcount != 1:
                    await connection.rollback()
                    return result(False, "Сытость и вода должны быть не ниже 50/100.")
                await connection.commit()
            return result(True, "Имя питомца обновлено в боте и миниапке")
    return result(False, "Неизвестное действие")


async def pet_room(request):
    user, db = await actor(request), request.app["db"]
    body = await request.json()
    if not isinstance(body, dict) or not isinstance(body.get("action"), str):
        raise ValueError("Выбери действие в комнате")
    uid = user["user_id"]
    action = body["action"]
    if action == "prepare":
        if not await db.feature_enabled("tamagotchi") or not await db.get_pet(uid, settle=False):
            return result(False, "Комната питомца сейчас недоступна")
        return web.json_response(await prepare_room(db, uid, body.get("item")))
    if action == "buy" and not isinstance(body.get("token"), str):
        raise ValueError("Сначала подтверди покупку")
    if action == "remove" and not isinstance(body.get("slot"), str):
        raise ValueError("Выбери предмет в комнате")
    return result(*(await change_room(
        db, uid, action, item_id=body.get("item"), slot=body.get("slot"), token=body.get("token"),
    )))


async def wallet_prepare(request):
    user, db, settings = await actor(request), request.app["db"], request.app["settings"]
    body = await request.json()
    action = body.get("action") if isinstance(body, dict) else None
    if action == "transfer":
        friend_id = body.get('friend_id')
        if friend_id is not None:
            from community_bot.friends_api import accepted

            if (type(friend_id) is not int or friend_id <= 0 or body.get('recipient')
                    or not await accepted(db, user['user_id'], friend_id)):
                raise ValueError('Выбери друга из актуального списка')
            target, label = await recipient(db, user['user_id'], str(friend_id))
        else:
            target, label = await recipient(db, user["user_id"], body.get("recipient"))
        amount = body.get("amount")
        if target == user["user_id"] or type(amount) is not int or not 1 <= amount <= 1_000_000:
            raise ValueError("Укажи другого участника и целую сумму от 1 до 1 000 000")
        percent = transfer_commission_percent(user["reputation"], settings.restricted_reputation_threshold)
        received = amount * (100 - percent) // 100
        if not received:
            raise ValueError("После комиссии получателю ничего не останется. Увеличь сумму")
        transfer_id = await db.create_transfer(user["user_id"], target, amount)
        token = await db.create_wallet_intent(
            user["user_id"],
            "transfer",
            amount,
            target_id=target,
            payload={"transfer_id": transfer_id, "percent": percent, **({"friend_id": friend_id} if friend_id else {})},
        )
        return web.json_response(
            {"token": token, "amount": amount, "received": received, "percent": percent, "recipient": label}
        )
    if action == "starter_pack":
        if await db.get_active_loan(user["user_id"]) or user["cookie_debt"]:
            raise ValueError("Сначала верни текущий стартер-пак или погаси долг")
        percent = loan_interest_percent(user["reputation"], settings.restricted_reputation_threshold)
        token = await db.create_wallet_intent(
            user["user_id"], "loan", LOAN_PRINCIPAL, payload={"interest_percent": percent}
        )
        return web.json_response(
            {
                "token": token,
                "amount": LOAN_PRINCIPAL,
                "days": LOAN_DAYS,
                "percent": percent,
                "due_amount": loan_repay_amount(LOAN_PRINCIPAL, percent),
            }
        )
    if action == "repay":
        debt = int(user["cookie_debt"])
        if debt:
            amount = min(user["cookies"], debt)
            item, payload = "debt_repay", {}
        else:
            loan = await db.get_active_loan(user["user_id"])
            if not loan:
                raise ValueError("Возвращать пока нечего")
            amount, item, payload = loan["due_amount"], "loan_repay", {"loan_id": loan["id"]}
        if amount <= 0 or amount > user["cookies"]:
            raise ValueError("Сначала пополни баланс для возврата")
        token = await db.create_wallet_intent(user["user_id"], item, amount, payload=payload)
        return web.json_response({"token": token, "amount": amount, "remaining_debt": max(0, debt - amount)})
    raise ValueError("Неизвестное действие кошелька")


async def repay_active(db, uid, intent):
    async with db.connect() as connection:
        await connection.execute("BEGIN IMMEDIATE")
        error = await db._consume_wallet_intent(connection, intent["token"], uid, "loan_repay", intent["price"], uid)
        if error:
            await connection.rollback()
            return False, error
        loan = await (
            await connection.execute(
                "SELECT * FROM cookie_loans WHERE id=? AND user_id=? AND status='active'",
                (intent["payload"]["loan_id"], uid),
            )
        ).fetchone()
        if not loan or loan["due_amount"] != intent["price"]:
            await connection.rollback()
            return False, "Стартер-пак уже возвращён или условия изменились"
        cursor = await connection.execute(
            "UPDATE users SET cookies=cookies-? WHERE user_id=? AND cookies>=?", (intent["price"], uid, intent["price"])
        )
        if cursor.rowcount != 1:
            await connection.rollback()
            return False, "Недостаточно печенек"
        now = datetime.now(UTC).isoformat()
        await connection.execute("UPDATE cookie_loans SET status='repaid',collected_at=? WHERE id=?", (now, loan["id"]))
        await connection.execute(
            "INSERT INTO transactions(user_id,amount,kind,details,created_at) VALUES(?,?,?,?,?)",
            (uid, -intent["price"], "loan_repay", f"loan:{loan['id']};early", now),
        )
        await connection.commit()
        return True, "Стартер-пак возвращён!"


async def wallet_confirm(request):
    user, db, settings = await actor(request), request.app["db"], request.app["settings"]
    body = await request.json()
    token = body.get("token") if isinstance(body, dict) else None
    if not isinstance(token, str):
        raise ValueError("Открой подтверждение заново")
    async with event_lock(db, "cabinet:" + token):
        intent = await db.get_wallet_intent(user["user_id"], token)
        if not intent:
            return result(False, "Подтверждение уже выполнено или устарело")
        item = intent["item"]
        if item == "transfer":
            ok, message, received = await db.complete_transfer(
                intent["payload"]["transfer_id"],
                user["user_id"],
                settings.restricted_reputation_threshold,
                intent_id=token,
            )
            if ok and request.app["bot"]:
                from community_bot.widget_notifications import Sender, send_service_notification

                await send_service_notification(
                    request.app["bot"], db, intent["target_id"], Sender(), "Перевод печенек",
                    f"Тебе перевели {received} 🍪.", "history",
                    event_key=f"transfer:{intent['payload']['transfer_id']}",
                )
            return result(ok, f"Перевод выполнен: получателю {received} 🍪" if ok else message)
        if item == "loan":
            ok, message, _ = await db.take_cookie_loan(
                user["user_id"], settings.restricted_reputation_threshold, intent_id=token
            )
            return result(ok, "НОРА — СТАРТЕР-ПАК: 100 🍪 на общем балансе. Помни о возврате." if ok else message)
        if item == "debt_repay":
            ok, message = await db.repay_cookie_debt(user["user_id"], intent["price"], intent_id=token)
            return result(ok, "Долг погашен на " + str(intent["price"]) + " 🍪" if ok else message)
        if item == "loan_repay":
            return result(*await repay_active(db, user["user_id"], intent))
    return result(False, "Это подтверждение не относится к кошельку")


async def wallet_history(request):
    user, db = await actor(request), request.app["db"]
    raw = request.query.get("offset", "0")
    before = request.query.get("before")
    direction = request.query.get("direction", "all")
    if (
        not raw.isascii() or not raw.isdecimal() or len(raw) > 8
        or direction not in HISTORY_FILTERS
        or (before is not None and (not before.isascii() or not before.isdecimal() or len(before) > 18))
    ):
        raise ValueError("Некорректная страница истории")
    offset = min(int(raw), 1_000_000)
    rows = await db.list_transactions(
        user["user_id"], 21, offset=offset, direction=direction, before=int(before) if before else None,
    )
    return web.json_response({
        "items": await describe_transactions(db, rows[:20]),
        "offset": offset,
        "has_more": len(rows) > 20,
        "next_before": str(rows[19]["id"]) if len(rows) > 20 else None,
    })


async def widget_notice(request):
    from community_bot.profile_access_rollout import REQUEST
    from community_bot.widget_notifications import NOTICE_ID, TARGETS

    notice_id = request.match_info["notice_id"]
    row = await request.app["db"].fetchone(
        "SELECT sender_label,title,preview,details,context,event_at,target FROM widget_notifications "
        "WHERE id=? AND recipient_id=? AND (event_key<>? OR read_at IS NULL)",
        (notice_id, request["actor"]["id"], REQUEST),
    ) if NOTICE_ID.fullmatch(notice_id) else None
    if row is None:
        return web.json_response({"error": "Уведомление недоступно"}, status=404)
    return web.json_response(dict(row, target_label=TARGETS[row["target"]]))


async def live_notices(request):
    """Small read-only feed, scoped to the authenticated member."""
    from community_bot.chess_invites import incoming as incoming_chess
    from community_bot.updates import latest_update

    db, uid = request.app["db"], request["actor"]["id"]
    rows = await db.fetchall(
        """SELECT n.id,n.channel,n.text,
                  CASE WHEN r.status='waiting' AND r.deadline>strftime('%s','now')
                       THEN COALESCE(json_extract(r.config,'$.game'),'durak') END AS game,
                  CASE WHEN r.status='waiting' AND r.deadline>strftime('%s','now')
                       THEN r.id END AS room,
                  p.value AS poker_room
           FROM notify_inbox n
           LEFT JOIN durak_invites i ON i.uid=n.user_id AND i.notice_id=n.id
           LEFT JOIN durak_rooms r ON r.id=i.room
           LEFT JOIN bot_state p ON p.key='poker_notice:' || n.id
           WHERE n.user_id=? AND n.read=0
             AND NOT EXISTS (SELECT 1 FROM notify_prefs np
                             WHERE np.user_id=n.user_id AND np.channel=n.channel AND np.enabled=0)

           ORDER BY n.id ASC LIMIT 30""", (uid,),
    )
    chess = {item["notice_id"]: item["token"] for item in await incoming_chess(db, uid)}
    items = []
    for row in rows:
        token = chess.get(row["id"])
        game = "chess" if token else row["game"] or ("poker" if row["poker_room"] else None)
        room = token or row["room"] or row["poker_room"]
        items.append({
            "id": f"inbox:{row['id']}", "kind": row["channel"],
            "text": plain_shop_text(row["text"])[:240], "game": game, "room": room,
        })
    widgets = await db.fetchall(
        """SELECT id,category,title,preview,target,event_key FROM widget_notifications
           WHERE recipient_id=? AND read_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM notify_prefs np
                             WHERE np.user_id=recipient_id AND np.channel=category AND np.enabled=0)
             AND event_key NOT LIKE 'legacy-inbox:%'
           ORDER BY created_at ASC LIMIT 30""", (uid,),
    )
    for row in widgets:
        items.append({
            "id": f"widget:{row['id']}", "kind": row["category"],
            "title": plain_shop_text(row["title"])[:90],
            "text": plain_shop_text(row["preview"])[:240], "target": row["target"],
        })
    update = latest_update()
    return web.json_response({
        "items": items,
        "unread": await db.notify_unread_count(uid),
        "news": {"id": update.number, "title": update.title, "text": update.summary},
    }, headers={"Cache-Control": "no-store"})


async def notices(request):
    from community_bot.birthday import pending_gift
    from community_bot.notify import CHANNELS
    from community_bot.profile_access_rollout import REQUEST
    from community_bot.widget_notifications import CATEGORIES

    user, db = await actor(request), request.app["db"]
    rows = await db.fetchall(
        """SELECT id,channel,text,created_at,read FROM notify_inbox WHERE user_id=?
           ORDER BY id=COALESCE((SELECT MAX(id) FROM notify_inbox WHERE user_id=? AND channel='winter_gift'),0) DESC,
                    read ASC,id DESC LIMIT 40""",
        (user["user_id"], user["user_id"]),
    )
    from community_bot.chess_invites import incoming as incoming_chess
    from community_bot.mafia_api import read_status
    from community_bot.sea_api import read_status as read_sea_status

    invitations = {item["room_id"]: item for item in (await read_status(db, user["user_id"]))["invites"]}
    sea_invitations = {item["room_id"]: item for item in (await read_sea_status(db, user["user_id"]))["invites"]}
    table_invitations = {i["notice_id"]: i for i in await db.fetchall(
        "SELECT i.notice_id,i.room,COALESCE(json_extract(r.config,'$.game'),'durak') AS game "
        "FROM durak_invites i JOIN durak_rooms r ON r.id=i.room "
        "WHERE i.uid=? AND r.status='waiting' AND r.deadline>strftime('%s','now')", (user["user_id"],))}
    chess = {item["notice_id"]: item["token"] for item in await incoming_chess(db, user["user_id"])}
    for row in rows:
        row["durak_invite"] = None
        row["chess_invite"] = chess.get(row["id"])
        if table_invite := table_invitations.get(row["id"]):
            row[table_invite["game"] + "_invite"] = table_invite["room"]
        room_id = await db.get_bot_state(f"mafia_notice:{row['id']}")
        row["mafia_invite"] = invitations.get(room_id)
        sea_id = await db.get_bot_state(f"sea_notice:{row['id']}")
        row["sea_invite"] = sea_invitations.get(sea_id)
        row["poker_invite"] = await db.get_bot_state(f"poker_notice:{row['id']}")
    widget_rows = await db.fetchall(
        "SELECT id,category,title,preview,details,event_at,target,read_at FROM widget_notifications "
        "WHERE recipient_id=? AND event_key NOT LIKE 'legacy-inbox:%' "
        "ORDER BY read_at IS NOT NULL,created_at DESC LIMIT 40", (user["user_id"],),
    )
    prefs = await db.notify_prefs_map(user["user_id"])
    return web.json_response(
        {
            "items": [
                dict(row, text=plain_shop_text(row["text"]), profile_invite=row["channel"] == REQUEST) for row in rows
            ],
            "widgets": [dict(row, read=row["read_at"] is not None) for row in widget_rows],
            "mafia_invites": [item for key, item in invitations.items()
                              if not any(row.get("mafia_invite") == item for row in rows)],
            "sea_invites": [item for key, item in sea_invitations.items()
                            if not any(row.get("sea_invite") == item for row in rows)],
            "unread": await db.notify_unread_count(user["user_id"]),
            "birthday_gift_day": await pending_gift(db, user["user_id"]),
            "channels": [
                {
                    "id": key,
                    "title": plain_shop_text(value[0]),
                    "description": value[1],
                    "enabled": bool(prefs.get(key, {}).get("enabled", 1)),
                    "digest": bool(prefs.get(key, {}).get("digest")),
                    "widget": key == "gifts",
                }
                for key, value in CHANNELS.items()
            ] + [
                {
                    "id": key, "title": title, "description": "HTML-уведомления в личном чате с Норой",
                    "enabled": bool(prefs.get(key, {}).get("enabled", 1)), "digest": False, "widget": True,
                }
                for key, title in CATEGORIES.items()
            ],
        }
    )


async def notices_update(request):
    from community_bot.birthday import claim_gift
    from community_bot.notify import CHANNELS
    from community_bot.profile_access_rollout import dismiss_profile_notice
    from community_bot.widget_notifications import CATEGORIES

    user, db = await actor(request), request.app["db"]
    body = await request.json()
    if not isinstance(body, dict):
        raise ValueError("Проверь настройки уведомлений")
    if body.get("action") == "dismiss_profile_invite":
        await dismiss_profile_notice(db, user["user_id"])
        return result(True, "Уведомление закрыто")
    if body.get("action") == "claim_birthday":
        day = body.get("day")
        if not isinstance(day, str):
            raise ValueError("Открой подарок заново")
        if not await claim_gift(db, user["user_id"], day):
            return result(False, "Подарок уже получен или недоступен")
        return result(True, "Подарок получен: +500 🍪!")
    if body.get("action") == "read_item":
        from community_bot.widget_inbox import mark_notice_read
        from community_bot.widget_notifications import NOTICE_ID

        item = body.get("id")
        uid = user["user_id"]
        if not isinstance(item, str):
            raise ValueError("Уведомление недоступно")
        if item.startswith("inbox:") and item[6:].isdigit() and len(item[6:]) <= 18:
            number = int(item[6:])
            await db.execute("UPDATE notify_inbox SET read=1 WHERE user_id=? AND id=?", (uid, number))
            linked = await db.fetchall("SELECT id FROM widget_notifications WHERE recipient_id=? AND event_key=?",
                                       (uid, f"legacy-inbox:{number}"))
            for row in linked:
                await mark_notice_read(db, uid, row["id"], delay=30)
                await db.execute("UPDATE widget_notifications SET read_at=COALESCE(read_at,strftime('%s','now')) "
                                 "WHERE recipient_id=? AND id=?", (uid, row["id"]))
        elif item.startswith("widget:") and NOTICE_ID.fullmatch(item[7:]):
            await mark_notice_read(db, uid, item[7:], delay=30)
            await db.execute("UPDATE widget_notifications SET read_at=COALESCE(read_at,strftime('%s','now')) "
                             "WHERE recipient_id=? AND id=?", (uid, item[7:]))
        else:
            raise ValueError("Уведомление недоступно")
        return result(True, "Прочитано")
    if body.get("action") == "read":
        through = body.get("through_id")
        if type(through) is not int or through < 0:
            raise ValueError("Открой уведомления заново")
        await db.execute("UPDATE notify_inbox SET read=1 WHERE user_id=? AND id<=?", (user["user_id"], through))
    else:
        channel, enabled, digest = body.get("channel"), body.get("enabled"), body.get("digest")
        if (not isinstance(channel, str) or channel not in CHANNELS.keys() | CATEGORIES.keys()
                or type(enabled) is not bool or type(digest) is not bool or (channel in CATEGORIES and digest)):
            raise ValueError("Проверь настройки канала")
        await db.execute(
            "INSERT INTO notify_prefs(user_id,channel,enabled,digest) VALUES(?,?,?,?) "
            "ON CONFLICT(user_id,channel) DO UPDATE SET enabled=excluded.enabled,digest=excluded.digest",
            (user["user_id"], channel, int(enabled), int(digest)),
        )
    return result(True, "Уведомления обновлены")
