from __future__ import annotations

import asyncio
from pathlib import Path

from aiogram import Bot, F, Router
from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError
from aiogram.types import (
    CallbackQuery,
    FSInputFile,
    InputMediaPhoto,
    InputRichBlockButtons,
    InputRichBlockDetails,
    InputRichBlockParagraph,
    InputRichBlockPhoto,
    InputRichMessage,
    Message,
    ReplyParameters,
    RichMessageButton,
)

from community_bot.config import Settings
from community_bot.database import Database
from community_bot.domain import ROLE_LEVELS
from community_bot.ephemeral import reply_ttl
from community_bot.helpers import delete_later, effective_role, rank_of_user
from community_bot.nora_links import nora_link_block

router = Router(name="commands_guide")

CLOSE_COMMANDS_CARD = "commands:close"
OPEN_COMMANDS_CARD = "commands:open"
COMMANDS_ART = Path(__file__).resolve().parent.parent / "assets" / "commands" / "guide.jpg"
COMMANDS_CARD_TTL = 60
_pending_cards: dict[tuple[int, int], tuple[int, asyncio.Task[None]]] = {}


async def _expire_card(message: Message, key: tuple[int, int]) -> None:
    try:
        await delete_later(message, COMMANDS_CARD_TTL)
    finally:
        _pending_cards.pop(key, None)


async def send_commands_card(
    message: Message, bot: Bot, *, requester_id: int | None = None,
    db: Database | None = None, settings: Settings | None = None,
) -> None:
    reply = None
    if requester_id is None:
        if message.from_user is None:
            return
        requester_id = message.from_user.id
    else:
        reply = ReplyParameters(message_id=message.message_id, allow_sending_without_reply=True)
    from community_bot.private_rich import standalone_rich_message

    staff = db is not None and settings is not None and (
        await effective_role(db, settings, requester_id) in {"moderator", "admin", "owner"}
    )
    moderation = InputRichBlockDetails(
        summary={"type": "marked", "text": "🛡 Модерация · нарушения по правилам"},
        blocks=[
            InputRichBlockParagraph(text="Нора правила — найти точные номера пунктов."),
            InputRichBlockParagraph(text="Нора нарушение 2.1.1 — ответом на сообщение нарушителя. "
                                   "Можно указать @имя перед пунктом."),
            InputRichBlockParagraph(text="Нора нарушение 2.1.4, 2.4.1 — несколько пунктов. "
                                   "Санкции разных групп складываются, дубликаты не учитываются."),
            InputRichBlockParagraph(text="/punish @имя 2.3.1 лс — в личке бота, для связанных личных сообщений."),
            InputRichBlockParagraph(text="Нора нарушения — закрытый журнал дел (право «Журнал»). "
                                   "Нора нарушения 123 — более ранние дела."),
            InputRichBlockParagraph(text="Нора отменить нарушение 123 ошибка в решении — отменить дело. "
                                   "В личке можно использовать /rulevoid 123 ошибка в решении."),
            InputRichBlockParagraph(text="Нора размут @имя / Нора разбан @имя причина — отдельно снять "
                                   "действующее ограничение. Отмена дела не снимает мут или бан."),
            InputRichBlockParagraph(text="Предупреждения действуют 12 суток. Третья группа может привести "
                                   "к бану по 2.6. Публичное решение сохраняется в чате."),
        ],
    ) if staff else None
    app = await nora_link_block(bot, "commands_guide", set(), "")
    rich_message = InputRichMessage(blocks=[
        InputRichBlockPhoto(photo=InputMediaPhoto(media=FSInputFile(COMMANDS_ART))),
        InputRichBlockDetails(summary="📜 Правила сообщества", blocks=[
            InputRichBlockParagraph(
                text="«Нора правила» — права участников, правила общения, санкции и порядок обжалования.",
            ),
        ]),
        InputRichBlockDetails(summary="❤️ Лайки и репутация", blocks=[
            InputRichBlockParagraph(
                text="Нажми ❤️ в профиле или ответь «Лайк», «Лайк лайк», «Нора, лайк», «Поцеловать», "
                     "сердечком любого цвета или эмодзи поцелуя. Можно написать «Нора лайк @имя». "
                     "Каждому участнику можно поставить по одному лайку до полуночи по Москве. "
                     "«Сброс всех лимитов» в магазине обновляет лимиты лайков и репутации.",
            ),
            InputRichBlockParagraph(
                text="«Обнять» работает как +реп. «Пнуть» и «Ударить» — как −реп. Напиши слово ответом или добавь "
                     "@имя. Слово можно повторить дважды. 👍 и 👎 работают как +реп и −реп. "
                     "Нора считает и реакции на сообщения, автора которых знает.",
            ),
        ]),
        InputRichBlockDetails(summary="💬 Статистика и топы", blocks=[
            InputRichBlockParagraph(
                text="«Нора топ» открывает рейтинг. Кнопки ❤️ 💬 🍪 переключают лайки, сообщения и печеньки. "
                     "«Нора топ неделя» и «Нора топ месяц» меняют период для сообщений.",
            ),
            InputRichBlockParagraph(
                text="«Нора стата @имя» показывает сообщения и дни в чате. Данные своего питомца видишь только ты.",
            ),
        ]),
        InputRichBlockDetails(summary="🐾 Нора ИИ и расшифровка", blocks=[
            InputRichBlockParagraph(
                text="Нора ИИ · Со 2-го уровня начни вопрос с «Нора» в основном чате или в личке. "
                     "Ответь на её сообщение, чтобы продолжить разговор.",
            ),
            InputRichBlockParagraph(
                text="Голосовое · Ответь на запись фразой «Нора, расшифруй». Под ней раскрой «Текст голосового».",
            ),
            InputRichBlockParagraph(
                text="Кружок · Ответь на видеокружок фразой «Нора, расшифруй». Под ним раскрой «Текст кружка». "
                     "Карточки записей закрываются по ❌ и исчезают через две минуты.",
            ),
        ]),
        InputRichBlockDetails(summary="🎵 Видео и музыка", blocks=[
            InputRichBlockParagraph(
                text="Видео · С 3-го уровня отправь «Нора» и публичную ссылку на TikTok, Reels или Shorts. "
                     "Нора пришлёт MP4, который можно сохранить из Telegram.",
            ),
            InputRichBlockParagraph(
                text="Музыка · Так же отправь ссылку на отдельный трек Яндекс Музыки. Нора пришлёт доступный MP3 "
                     "и подпишет фрагмент, если источник отдаёт только его. Лимит общий: 5 файлов в сутки.",
            ),
            InputRichBlockParagraph(
                text="Трек профиля · Ответь «Нора добавить», «добавить» или «+» на файл MP3 или M4A до 20 МБ. "
                     "Новый трек заменит предыдущий. Плеер появится под возрастом.",
            ),
            InputRichBlockParagraph(
                text="Мои треки · Нажми ➕🎵 в чужом профиле, чтобы сохранить музыку в личной коллекции. "
                     "«Нора треки» откроет коллекцию в личке, а 🎧 в своём профиле откроет её в карточке. "
                     "«Нора треки @имя» откроет чужую коллекцию, если владелец сделал её публичной.",
            ),
        ]),
        InputRichBlockDetails(summary="🎮 Кинотеатр, Дурак и гости", blocks=[
            InputRichBlockParagraph(
                text="Кинотеатр · Ответь «Нора, в кино» на MP4 до 20 МБ. В 3D-кинотеатре открой «Проектор» "
                     "и выбери ролик в разделе «Видео из Telegram».",
            ),
            InputRichBlockParagraph(
                text="В Mini App открой «Коммьюнити» → «Игры». Там общие лобби «Дурака», «Мафии» и «Морского боя». "
                     "В 3D-игре можно обустроить свою нору и пригласить друзей посмотреть видео по телевизору.",
            ),
        ]),
        *([moderation] if moderation else []),
        *([app] if app else []),
        InputRichBlockButtons(buttons=[
            RichMessageButton(text="Закрыть", style="danger", callback_data=CLOSE_COMMANDS_CARD),
        ], align="center"),
    ])
    if message.chat.type in {"group", "supergroup"}:
        from community_bot.recipient_panel import send_panel

        await send_panel(
            message, requester_id, "Открой Mini App Норы, чтобы посмотреть команды.",
            rich=InputRichMessage(blocks=rich_message.blocks[:-1]),
            photo=FSInputFile(COMMANDS_ART),
        )
        return
    with reply_ttl(None), standalone_rich_message():
        sent = await bot.send_rich_message(
            message.chat.id,
            rich_message=rich_message,
            message_thread_id=message.message_thread_id if message.is_topic_message else None,
            reply_parameters=reply,
        )
    key = (sent.chat.id, sent.message_id)
    _pending_cards[key] = (requester_id, asyncio.create_task(_expire_card(sent, key)))


@router.callback_query(F.data == OPEN_COMMANDS_CARD)
async def open_commands_card(callback: CallbackQuery, bot: Bot, db: Database, settings: Settings) -> None:
    await callback.answer()
    if isinstance(callback.message, Message):
        await send_commands_card(callback.message, bot, requester_id=callback.from_user.id, db=db, settings=settings)


async def _can_close(
    message: Message, actor_id: int, requester_id: int, bot: Bot, db: Database, settings: Settings,
) -> bool:
    if actor_id == requester_id:
        return True
    if message.chat.type not in {"group", "supergroup"}:
        return False
    if await rank_of_user(db, settings, actor_id) >= ROLE_LEVELS["moderator"]:
        return True
    try:
        member = await bot.get_chat_member(message.chat.id, actor_id)
    except TelegramAPIError:
        return False
    return member.status in {ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}


@router.callback_query(F.data == CLOSE_COMMANDS_CARD)
async def close_commands_card(callback: CallbackQuery, bot: Bot, db: Database, settings: Settings) -> None:
    message = callback.message
    if not isinstance(message, Message):
        await callback.answer()
        return
    key = (message.chat.id, message.message_id)
    card = _pending_cards.get(key)
    if card is None:
        await callback.answer("Карточка уже недоступна.")
        return
    requester_id, timer = card
    if not await _can_close(message, callback.from_user.id, requester_id, bot, db, settings):
        await callback.answer("Закрыть карточку может автор запроса или модератор.", show_alert=True)
        return
    try:
        await message.delete()
    except (TelegramBadRequest, TelegramForbiddenError):
        await callback.answer("Не удалось закрыть карточку.")
        return
    _pending_cards.pop(key, None)
    timer.cancel()
    await callback.answer()
