"""Private, read-only live account cards. No balance or reputation in public_data."""
from __future__ import annotations

import json
import logging
import zlib
from pathlib import Path
from typing import ClassVar

from aiogram.exceptions import ClientDecodeError, TelegramAPIError
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from community_bot.access import registered_app_allowed
from community_bot.domain import reputation_tier, transfer_commission_percent
from community_bot.message_widgets import AnswerWidgetQuery, EditMessageWidgetData, SendWidget

logger = logging.getLogger(__name__)
KINDS = {"wallet", "reputation"}
TEMPLATE = Path(__file__).with_name("widgets") / "account.html"


class AccountWidget(SendWidget):
    _nora_stable_first: ClassVar[bool] = True
    width: int | None = None
    height: int | None = None
    chat_data: str
    protect_content: bool = True


class AccountEdit(EditMessageWidgetData):
    _nora_stable_first: ClassVar[bool] = True


class AccountAnswer(AnswerWidgetQuery):
    _nora_stable_first: ClassVar[bool] = True


def account_state(user, settings, kind):
    reputation = int(user["reputation"])
    threshold = settings.restricted_reputation_threshold
    tier = reputation_tier(reputation, threshold)
    if kind == "wallet":
        return {"value": int(user["cookies"]), "tier": tier.label.capitalize(),
                "commission": transfer_commission_percent(reputation, threshold),
                "debt": int(user.get("cookie_debt") or 0)}
    target = threshold if reputation < threshold else 70 if reputation < 70 else 90
    return {"value": reputation, "tier": tier.label.capitalize(), "rank": tier.key,
            "target": target, "remaining": max(0, target - reputation),
            "discount": tier.discount, "actions": tier.daily_actions}


def widget_document(kind):
    if kind not in KINDS:
        raise ValueError("Unknown account widget")
    html = TEMPLATE.read_text(encoding="utf-8").replace("/*KIND*/null", json.dumps(kind))
    raw = html.encode("utf-8")
    if len(raw) > 32768 or len(zlib.compress(raw, 9)) > 4096:
        raise ValueError("Account widget exceeds Telegram HTML limits")
    return html


async def read_state(db, settings, uid, kind):
    if kind not in KINDS or not await registered_app_allowed(db, settings, uid):
        return None
    user = await db.get_user(uid)
    return account_state(user, settings, kind) if user else None


async def send_account_widget(message, db, settings, kind):
    actor = message.from_user
    if not actor or actor.is_bot or message.chat.type != "private" or message.chat.id != actor.id:
        return False
    state = await read_state(db, settings, actor.id, kind)
    if state is None:
        return False
    title = "Кошелёк" if kind == "wallet" else "Репутация"
    bot = message.bot
    payload = json.dumps(state, ensure_ascii=False)
    markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(
        text="Открыть в Норе",
        url="https://t.me/nora_community_bot?startapp=" + (
            "nora_to_wallet" if kind == "wallet" else "nora_to_lk"
        ),
    )]])
    try:
        sent = await bot(AccountWidget(
            chat_id=actor.id, html=widget_document(kind), caption=title, chat_data=payload,
            allow_queries=True, reply_markup=markup,
        ), request_timeout=8)
        if sent:
            return True
    except (TelegramAPIError, ClientDecodeError) as error:
        logger.warning("Account widget delivery unavailable (%s); showing private card", type(error).__name__)
    if kind == "wallet":
        return False
    await message.answer(
        f"Репутация: {state['value']}\nРанг: {state['tier']}\nСкидка: {state['discount']}%\n"
        f"До следующего ранга: {state['remaining']}",
        reply_markup=markup, protect_content=True,
    )
    return True


async def handle_account_query(bot, db, settings, query):
    data = query.get("data")
    if not isinstance(data, str) or not data.startswith("nora-account:"):
        return False
    query_id = query.get("id")
    if not isinstance(query_id, str) or not query_id:
        return True
    kind = data.removeprefix("nora-account:")
    chat, sender = query.get("chat"), query.get("from")
    mode = query.get("type")
    mid = query.get("message_id")
    valid = (isinstance(chat, dict) and chat.get("type") == "private"
             and type(chat.get("id")) is int and chat["id"] > 0
             and isinstance(sender, dict) and sender.get("id") == chat["id"]
             and isinstance(mode, dict) and mode.get("type") == "data"
             and type(mid) is int and mid > 0 and not query.get("inline_message_id")
             and not query.get("widget_id"))
    state = await read_state(db, settings, chat["id"], kind) if valid else None
    result = {"ok": bool(state), "state": state}
    if state:
        try:
            await bot(AccountEdit(chat_id=chat["id"], message_id=mid,
                                            chat_data=json.dumps(state, ensure_ascii=False)), request_timeout=5)
        except (TelegramAPIError, ClientDecodeError):
            logger.info("Account widget state edit unavailable; returning fresh data directly")
    try:
        await bot(AccountAnswer(widget_query_id=query_id, data=json.dumps(result, ensure_ascii=False)),
                  request_timeout=5)
    except (TelegramAPIError, ClientDecodeError):
        logger.info("Account widget query expired or unavailable")
    return True
