"""One-time DODGE leaderboard reset and community-only Rich announcement."""
from __future__ import annotations

import io
import logging
import math
import os
from pathlib import Path

from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import (
    BufferedInputFile, InlineKeyboardButton, InlineKeyboardMarkup,
    InputMediaPhoto, InputRichBlockButtons, InputRichBlockParagraph,
    InputRichBlockPhoto, InputRichBlockSectionHeading, InputRichMessage,
    RichMessageButton,
)
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from community_bot.ephemeral import keep_in_chat
from community_bot.group_message_close import HOME_SCREEN_LABEL, HOME_SCREEN_PARAM, without_group_close

logger = logging.getLogger(__name__)
KEY = "dot_dodge_announcement_20261129"
RESET_KEY = KEY + ":reset"
ROOT = Path(__file__).resolve().parent.parent / "assets"


def cover() -> bytes:
    w, h = 1200, 720
    image = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(image)
    for y in range(h):
        k = 1 - y / h
        d.line((0, y, w, y), fill=(int(8+7*k), int(10+12*k), int(17+23*k)))
    # An abstract narrow corridor, with clear space reserved for typography.
    points = []
    for y in range(-40, h+41, 4):
        center = 866 + 103*math.sin(y*.009+1.1) + 31*math.sin(y*.018)
        half = 116 - 42*(y+40)/(h+80)
        points.append((y, center-half, center+half))
    for side, outer in ((1, 660), (2, w+20)):
        poly = [(outer, points[0][0])] + [(p[side], p[0]) for p in points] + [(outer, points[-1][0])]
        d.polygon(poly, fill="#17243a")
        d.line([(p[side], p[0]) for p in points], fill="#86a7ce", width=2)
        shift = -16 if side == 1 else 16
        d.line([(p[side]+shift, p[0]) for p in points], fill="#2c405c", width=3)
    y = 426
    x = 866 + 103*math.sin(y*.009+1.1) + 31*math.sin(y*.018)
    tail = [(866+103*math.sin(v*.009+1.1)+31*math.sin(v*.018),v) for v in range(600,y-1,-4)]
    glow = Image.new("RGBA", (w,h))
    g = ImageDraw.Draw(glow)
    g.line(tail, fill=(255,36,82,150), width=15)
    g.ellipse((x-24,y-24,x+24,y+24), fill=(255,35,80,230))
    image = Image.alpha_composite(image.convert("RGBA"), glow.filter(ImageFilter.GaussianBlur(24))).convert("RGB")
    d = ImageDraw.Draw(image)
    for i in range(1,len(tail)):
        f=i/len(tail)
        d.line([tail[i-1],tail[i]],fill=(int(38+210*f),int(19+28*f),int(31+43*f)),width=max(1,int(5*f)))
    d.ellipse((x-12,y-12,x+12,y+12),fill="#ff2455")
    d.ellipse((x-5,y-7,x+1,y-1),fill="#ffd3df")
    font = ROOT / "fonts" / "Inter-Bold.ttf"
    big = ImageFont.truetype(str(font), 150)
    title = ImageFont.truetype(str(font), 58)
    small = ImageFont.truetype(str(font), 25)
    x0=86
    for char, color in (("D","#f5f5f7"),("O","#fa2450"),("T","#f5f5f7")):
        d.text((x0, 135),char,font=big,fill=color)
        x0 += d.textlength(char,font=big)-4
    d.text((91, 325),"DODGE",font=title,fill="#e6edfa")
    d.line((94,415,450,415),fill="#36445b",width=2)
    d.text((94, 455),"НОВЫЙ УРОВЕНЬ",font=small,fill="#aabbd0")
    d.text((94, 496),"НОВЫЙ ТОП",font=small,fill="#aabbd0")
    out=io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def rich_post(username):
    base=f"https://t.me/{username}?startapp"
    return InputRichMessage(blocks=[
        InputRichBlockSectionHeading(text="DOT / DODGE", size=1),
        InputRichBlockPhoto(photo=InputMediaPhoto(media=BufferedInputFile(cover(), filename="dot-dodge.png"))),
        InputRichBlockParagraph(text="Новый уровень. Новые правила."),
        InputRichBlockParagraph(text="Рамка разрушена. Теперь веди точку по узкому коридору на весь экран, не касаясь стен. Светящийся след, тактильная отдача и испытание на точность."),
        InputRichBlockParagraph(text="В честь обновления мы обнулили таблицу лидеров. У каждого есть шанс стать первым."),
        {"type":"blockquote","blocks":[{"type":"paragraph","text":"🍪 Побей мировой рекорд и забери печеньки за полёт на основной баланс!"}]},
        InputRichBlockButtons(buttons=[RichMessageButton(text="Играть в DOT",url=base+"=nora_to_dot",style="danger")]),
        InputRichBlockButtons(buttons=[RichMessageButton(text=HOME_SCREEN_LABEL,url=base+"="+HOME_SCREEN_PARAM,style="primary")]),
    ], skip_entity_detection=True)


async def reset_once(db):
    # Transactional archive and marker: restarts never erase newly earned records.
    async with db.connect() as conn:
        await conn.execute("BEGIN IMMEDIATE")
        row=await (await conn.execute("SELECT 1 FROM bot_state WHERE key=?", (RESET_KEY,))).fetchone()
        if row:
            await conn.commit()
            return False
        await conn.execute("CREATE TABLE mini_dot_records_before_dodge_20261129 AS SELECT * FROM mini_dot_records")
        await conn.execute("DELETE FROM mini_dot_records")
        await conn.execute("INSERT INTO bot_state(key,value) VALUES(?,?)", (RESET_KEY,"1"))
        await conn.commit()
        return True


async def run(db, settings, bot):
    if (os.getenv("RAILWAY_SERVICE_ID") != "dae67cd6-25ee-4710-b11a-7c8f6801e35b"
        or os.getenv("RAILWAY_ENVIRONMENT_ID") != "136c278e-4a0f-4b54-986c-8b64f9d69ad6"
        or not settings.community_chat_id):
        return
    try:
        if await db.get_bot_state(KEY+":pinned") == "1":
            await publish_channel_once(db, settings, bot)
            return
        username=(await bot.me()).username
        if not username:
            return
        chat=await bot.get_chat(settings.community_chat_id)
        if chat.type not in {"group","supergroup"}:
            raise RuntimeError("DODGE announcement requires a community group")
        mid=await db.get_bot_state(KEY)
        if not mid:
            if await db.get_bot_state(KEY+":sending"):
                logger.warning("DOT DODGE announcement delivery uncertain; duplicate suppressed")
                return
            rich=rich_post(username)
            markup=InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="НОРА",url=f"https://t.me/{username}?startapp")]])
            if await reset_once(db):
                logger.info("DOT DODGE leaderboard archived and reset")
            await db.set_bot_state(KEY+":sending","1")
            try:
                with keep_in_chat(), without_group_close():
                    sent=await bot.send_rich_message(chat.id,rich_message=rich,reply_markup=markup)
            except (TelegramBadRequest,TelegramForbiddenError,TelegramRetryAfter):
                await db.execute("DELETE FROM bot_state WHERE key=?", (KEY+":sending",))
                raise
            mid=str(sent.message_id)
            await db.set_bot_state(KEY,mid)
            logger.info("DOT DODGE Rich post sent: message_id=%s",mid)
        await bot.pin_chat_message(chat.id,int(mid),disable_notification=True)
        await db.set_bot_state("last_announcement_message_id",mid)
        await db.set_bot_state(KEY+":pinned","1")
        logger.info("DOT DODGE Rich announcement published and pinned: message_id=%s",mid)
        await publish_channel_once(db, settings, bot)
    except Exception:
        logger.exception("DOT DODGE announcement not confirmed")


async def publish_channel_once(db, settings, bot):
    """Deliver the same release independently to the verified updates channel, without pinning."""
    from community_bot.updates_feed import target, is_updates_chat

    key = KEY + ":channel"
    if await db.get_bot_state(key):
        return
    if not await db.get_bot_state(RESET_KEY):
        return
    destination = target()
    if not destination:
        return
    try:
        chat = await bot.get_chat(destination)
        if not is_updates_chat(chat) or chat.type != "channel" or chat.id == settings.community_chat_id:
            logger.warning("DOT DODGE updates destination is not a separate verified channel")
            return
        if await db.get_bot_state(key + ":sending"):
            logger.warning("DOT DODGE channel delivery uncertain; duplicate suppressed")
            return
        username = (await bot.me()).username
        if not username:
            return
        rich = rich_post(username)
        markup = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="НОРА", url=f"https://t.me/{username}?startapp")]])
        await db.set_bot_state(key + ":sending", "1")
        try:
            with keep_in_chat(), without_group_close():
                sent = await bot.send_rich_message(chat.id, rich_message=rich, reply_markup=markup)
        except (TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter):
            await db.execute("DELETE FROM bot_state WHERE key=?", (key + ":sending",))
            raise
        await db.set_bot_state(key, str(sent.message_id))
        logger.info("DOT DODGE Rich announcement published in channel: message_id=%s", sent.message_id)
    except Exception:
        logger.exception("DOT DODGE channel announcement not confirmed")
