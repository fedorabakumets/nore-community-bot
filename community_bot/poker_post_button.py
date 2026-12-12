"""One-time edits of the owner-authored Nora tournament announcement."""
import asyncio
import logging

from aiogram.exceptions import TelegramBadRequest
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, InputRichBlockButtons, RichMessageButton

from community_bot.group_message_close import without_group_close
from community_bot.poker_dec26 import POST_KEY, post_content, post_emojis, registration_open
from community_bot.reply_rich import bot_publication
from community_bot.updates_feed import is_production

logger = logging.getLogger(__name__)
CHANNEL = "@noranoranoranoranora"
POST_ID = 37
STATE = "owner_post_37:nora_button"
APP = "https://t.me/nora_community_bot?startapp"
LOCK = asyncio.Lock()
RESTORE = "owner_post_37:restore_v1"
REGISTRATION = APP + "=nora_poker_dec26"


async def restore(db, bot, channel, keyboard):
    if not registration_open() or await db.get_bot_state(RESTORE):
        return
    if await db.get_bot_state(POST_KEY) != f"{channel.id}:36":
        return
    emojis = await post_emojis(bot)
    if not emojis:
        logger.warning("Nora post 37 unchanged: branded emoji pack could not be verified")
        return
    rich = post_content(0, emojis)
    for index, block in enumerate(rich.blocks):
        if isinstance(block, InputRichBlockButtons):
            rich.blocks[index] = InputRichBlockButtons(
                align="center",
                buttons=[RichMessageButton(text="ЗАРЕГИСТРИРОВАТЬСЯ", style="success", url=REGISTRATION)],
            )
            break
    else:
        raise ValueError("Tournament announcement is missing its registration block")
    # Commit the attempt first; do not retry an uncertain edit on a later startup.
    async with db.connect() as conn:
        claimed = await conn.execute(
            "INSERT INTO bot_state(key,value) VALUES (?, 'attempted') ON CONFLICT(key) DO NOTHING",
            (RESTORE,),
        )
        await conn.commit()
        if claimed.rowcount != 1:
            return
    with without_group_close(), bot_publication():
        edited = await bot.edit_message_text(
            chat_id=channel.id, message_id=POST_ID, rich_message=rich, reply_markup=keyboard,
        )
    if edited.message_id != POST_ID or edited.chat.id != channel.id or not edited.rich_message:
        logger.warning("Nora post 37 restore response could not be verified")
        return
    await db.set_bot_state(RESTORE, "confirmed")
    logger.info("Nora post %s restored in place; Rich content confirmed", POST_ID)


async def run(db, settings, bot):
    if not is_production() or not settings.community_chat_id:
        return
    async with LOCK:
        try:
            button_done = await db.get_bot_state(STATE) == "red"
            if button_done and await db.get_bot_state(RESTORE):
                return
            channel = await bot.get_chat(CHANNEL)
            if channel.type != "channel" or channel.linked_chat_id != settings.community_chat_id:
                logger.warning("Nora post 37 button not applied: channel linkage did not match")
                return
            button = InlineKeyboardButton(text="НОРА", url=APP, style="danger")
            keyboard = InlineKeyboardMarkup(inline_keyboard=[[button]])
            if not button_done:
                try:
                    with without_group_close(), bot_publication():
                        await bot.edit_message_reply_markup(
                            chat_id=channel.id, message_id=POST_ID, reply_markup=keyboard,
                        )
                except TelegramBadRequest as exc:
                    if "not modified" not in exc.message.lower():
                        raise
                await db.set_bot_state(STATE, "red")
                logger.info("Nora red inline button confirmed on post %s", POST_ID)
            await restore(db, bot, channel, keyboard)
        except TelegramBadRequest as exc:
            logger.warning("Nora post 37 edit rejected: %s", exc.message)
        except Exception:
            logger.exception("Nora post 37 edit was not confirmed")


LOCATION_POST_ID = 39
LOCATION_STATE = "owner_post_39:nora_red_button_v1"


async def attach_location_button(db, settings, bot):
    if not is_production() or not settings.community_chat_id:
        return
    try:
        if await db.get_bot_state(LOCATION_STATE):
            return
        channel = await bot.get_chat(CHANNEL)
        if channel.type != "channel" or channel.linked_chat_id != settings.community_chat_id:
            logger.warning("Nora post 39 unchanged: channel linkage did not match")
            return
        keyboard = InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="НОРА", url=APP, style="danger")]],
        )
        async with db.connect() as conn:
            claimed = await conn.execute(
                "INSERT INTO bot_state(key,value) VALUES (?, 'attempted') ON CONFLICT(key) DO NOTHING",
                (LOCATION_STATE,),
            )
            await conn.commit()
            if claimed.rowcount != 1:
                return
        # Do not supply text, entities or media, even if Telegram rejects the edit.
        with without_group_close(), bot_publication():
            edited = await bot.edit_message_reply_markup(
                chat_id=channel.id, message_id=LOCATION_POST_ID, reply_markup=keyboard,
            )
        if (
            getattr(edited, "message_id", None) != LOCATION_POST_ID
            or edited.chat.id != channel.id
            or edited.reply_markup != keyboard
        ):
            logger.warning("Nora post 39 reply markup response could not be verified")
            return
        await db.set_bot_state(LOCATION_STATE, "confirmed")
        logger.info("Nora red inline button confirmed on post 39 (rich=%s)", bool(edited.rich_message))
    except TelegramBadRequest as exc:
        if "not modified" in exc.message.lower():
            await db.set_bot_state(LOCATION_STATE, "confirmed")
            logger.info("Nora red inline button already present on post 39")
        else:
            logger.warning("Nora post 39 reply markup rejected: %s", exc.message)
    except Exception:
        logger.exception("Nora post 39 reply markup was not confirmed")
