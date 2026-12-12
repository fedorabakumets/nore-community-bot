from pathlib import Path

from aiogram import Bot
from aiogram.types import (
    FSInputFile,
    InputMediaPhoto,
    InputRichBlockButtons,
    InputRichBlockParagraph,
    InputRichBlockPhoto,
    InputRichMessage,
    RichMessageButton,
    RichTextMention,
    RichTextTextMention,
    User,
)

from community_bot.commands_guide import OPEN_COMMANDS_CARD
from community_bot.ephemeral import keep_in_chat
from community_bot.routers.nora import OPEN_RULES_CARD

WELCOME_ART = Path(__file__).resolve().parent.parent / "assets" / "welcome" / "new-member.jpg"


async def send_member_welcome(bot: Bot, chat_id: int, member: User) -> None:
    me = await bot.me()
    if member.username:
        mention = RichTextMention(text=f"@{member.username}", username=member.username)
    else:
        mention = RichTextTextMention(text=member.full_name, user=member)
    blocks = [
        InputRichBlockPhoto(photo=InputMediaPhoto(media=FSInputFile(WELCOME_ART))),
        InputRichBlockParagraph(text=["Привет, ", mention, "!"]),
        InputRichBlockParagraph(text=(
            "Помни! Мы с уважением относимся к каждому. Перед общением не забудь прочитать правила ❤️"
        )),
        InputRichBlockButtons(align="center", buttons=[
            RichMessageButton(text="КОМАНДЫ", style="primary", callback_data=OPEN_COMMANDS_CARD),
            RichMessageButton(text="ПРАВИЛА", style="success", callback_data=OPEN_RULES_CARD),
            RichMessageButton(text="НОРА", style="danger", url=f"https://t.me/{me.username}?startapp"),
        ]),
    ]
    with keep_in_chat():
        await bot.send_rich_message(chat_id, rich_message=InputRichMessage(blocks=blocks))
