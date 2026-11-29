from __future__ import annotations

import asyncio
import re
from html import escape

from aiogram import F, Router
from aiogram.dispatcher.event.bases import SkipHandler
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramNotFound
from aiogram.filters import Filter, StateFilter
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    InputRichBlockButtons,
    InputRichBlockDetails,
    InputRichBlockParagraph,
    InputRichMessage,
    LinkPreviewOptions,
    Message,
    ReplyParameters,
    RichMessageButton,
)

from community_bot.aliases import command_or_alias, message_trigger, parse_trigger
from community_bot.chat_memory import retention_notice
from community_bot.command_registry import get_command, nora_enabled
from community_bot.community_facts import community_fact
from community_bot.config import Settings
from community_bot.database import Database
from community_bot.ephemeral import delete_user_command, expire_reply, reply_ttl
from community_bot.nora import reply_for, reply_ttl_seconds, rule_intent, strip_address
from community_bot.nora_knowledge import is_nora_topic
from community_bot.nora_speech import CLOSE_SPEECH_CARD
from community_bot.openrouter_chat import OpenRouterChat, archive_question
from community_bot.pet_care import care_error
from community_bot.pet_progress import level
from community_bot.pet_video import PetVideoQueue, video_command
from community_bot.private_rich import standalone_rich_message
from community_bot.profile_track import save_from_message, track_command
from community_bot.reply_rich import bot_publication

router = Router(name="nora")
assistant_router = Router(name="nora_assistant")

_NORA = re.compile(r"(?i)^\s*нора\b")
_speech_cards: dict[tuple[int, int], tuple[int, asyncio.Task[None]]] = {}


async def assistant_access_error(user_id: int, db: Database | None) -> str | None:
    if db is None or not await db.feature_enabled("tamagotchi"):
        return "Нора ИИ сейчас недоступна: питомцы временно отключены."
    pet_level = await level(db, user_id)
    pet = await db.get_pet(user_id, settle=pet_level >= 2)
    if not pet:
        return "Чтобы общаться с Норой ИИ, сначала заведите питомца и достигните 2 уровня."
    if pet_level < 2:
        return "Нора ИИ открывается на 2 уровне питомца."
    if pet.get("expedition_until"):
        return "Пока питомец в походе, Нора ИИ недоступна. Верните питомца через «Питомец» или /pet."
    return care_error(pet)


def _noted_answer(prompt: str, answer: str, settings: Settings) -> str:
    from datetime import datetime
    from zoneinfo import ZoneInfo

    note = retention_notice(prompt, datetime.now(ZoneInfo(settings.timezone))) if archive_question(prompt) else None
    return f"{note}\n\n{answer}" if note else answer


async def _respond_to_speech(
    message: Message, source: Message, chat: OpenRouterChat, prompt: str, db: Database | None,
) -> None:
    assert message.from_user is not None
    user_id = message.from_user.id
    result = await assistant_access_error(user_id, db)
    if result is None:
        result = await chat.answer_speech(source, prompt, user_id)
    with standalone_rich_message(), reply_ttl(None), bot_publication():
        if isinstance(result, str):
            sent = await message.reply(result, parse_mode=None)
        else:
            transcript, answer = result
            summary = "Текст голосового" if source.voice else "Текст кружка"
            blocks = [InputRichBlockParagraph(text=answer)] if answer else []
            dismiss = RichMessageButton(text="❌", style="link", callback_data=CLOSE_SPEECH_CARD)
            rich = InputRichMessage(blocks=[
                *blocks,
                InputRichBlockDetails(summary=summary, blocks=[InputRichBlockParagraph(text=transcript)]),
                InputRichBlockButtons(buttons=[dismiss]),
            ], skip_entity_detection=True)
            options = {
                "message_thread_id": message.message_thread_id if message.is_topic_message else None,
                "reply_parameters": ReplyParameters(message_id=source.message_id, allow_sending_without_reply=True),
            }
            try:
                sent = await message.bot.send_rich_message(message.chat.id, rich_message=rich, **options)
            except (TelegramBadRequest, TelegramNotFound):
                prefix = escape(answer) + "\n\n" if answer else ""
                # Telegram measures text in UTF-16 units. Keep room for the answer and expandable quote.
                remaining = 3900 * 2 - len(answer.encode("utf-16-le"))
                plain = transcript.encode("utf-16-le")[:remaining]
                content = escape(plain.decode("utf-16-le", "ignore"))
                text = f"{prefix}<blockquote expandable>{summary}\n{content}</blockquote>"
                button = InlineKeyboardButton(text="❌", callback_data=CLOSE_SPEECH_CARD)
                keyboard = InlineKeyboardMarkup(inline_keyboard=[[button]])
                sent = await message.bot.send_message(
                    message.chat.id, text, parse_mode="HTML", reply_markup=keyboard,
                    link_preview_options=LinkPreviewOptions(is_disabled=True), **options,
                )
    timer = expire_reply(sent, 120)
    if not isinstance(result, str):
        key = (sent.chat.id, sent.message_id)
        _speech_cards[key] = (user_id, timer)
        timer.add_done_callback(lambda _: _speech_cards.pop(key, None))


@router.callback_query(F.data == CLOSE_SPEECH_CARD)
async def close_speech(callback: CallbackQuery) -> None:
    message = callback.message
    if not isinstance(message, Message):
        await callback.answer()
        return
    card = _speech_cards.get((message.chat.id, message.message_id))
    if card is None:
        await callback.answer("Карточка уже недоступна.")
        return
    user_id, timer = card
    if callback.from_user.id != user_id:
        await callback.answer("Закрыть карточку может тот, кто её запросил.")
        return
    try:
        await message.delete()
    except TelegramAPIError:
        await callback.answer("Не удалось закрыть карточку.")
        return
    timer.cancel()
    await callback.answer()


async def _respond_to_prompt(
    message: Message,
    settings: Settings,
    chat: OpenRouterChat,
    prompt: str,
    history: list[dict[str, str]] | None = None,
    conversation_id: str | None = None,
) -> None:
    assert message.from_user is not None
    reply_options = LinkPreviewOptions(is_disabled=True)
    fact = await community_fact(prompt, message, settings)
    if fact is not None:
        await message.reply(fact, parse_mode=None, allow_sending_without_reply=True, link_preview_options=reply_options)
        return
    if history is None:
        answer = await chat.answer(prompt, message.from_user.id, message=message)
    else:
        answer = await chat.answer_with_history(history, prompt, message.from_user.id, message=message)
    if not answer:
        return
    sent = await message.reply(
        _noted_answer(prompt, answer, settings),
        parse_mode=None,
        allow_sending_without_reply=True,
        link_preview_options=reply_options,
    )
    sent_id = getattr(sent, "message_id", None)
    if isinstance(sent_id, int):
        chat.remember_dialogue(
            chat_id=message.chat.id,
            user_id=message.from_user.id,
            prompt=prompt,
            answer=answer,
            message_id=sent_id,
            conversation_id=conversation_id,
        )


@assistant_router.message(
    F.text.regexp(_NORA), F.chat.type.in_({"private", "group", "supergroup"}), StateFilter(None),
)
async def nora_address(
    message: Message, settings: Settings, openrouter_chat: OpenRouterChat | None = None,
    db: Database | None = None,
) -> None:
    if not message.from_user or message.from_user.is_bot:
        return
    text = message.text or ""
    if video_command(text):
        return
    if message_trigger(message) or parse_trigger(text):
        raise SkipHandler
    body = strip_address(text)
    if body is None:
        return
    source = getattr(message, "reply_to_message", None)
    if source and source.chat.id == message.chat.id and (source.voice or source.video_note):
        if not nora_enabled() or message.sender_chat or message.forward_origin or message.via_bot:
            return
        if message.chat.type != "private" and message.chat.id != settings.community_chat_id:
            return
        if openrouter_chat is not None:
            await _respond_to_speech(message, source, openrouter_chat, body, db)
        return
    if openrouter_chat is not None and (rule_intent(body) is None or archive_question(body) or is_nora_topic(body)):
        if not nora_enabled():
            return
        prompt = openrouter_chat.prompt_for(message)
        if not prompt:
            return
        error = await assistant_access_error(message.from_user.id, db)
        if error:
            await message.reply(error, parse_mode=None)
            return
        if message.reply_to_message is not None:
            found = openrouter_chat.continuation_for(message)
            if found is not None:
                await _respond_to_prompt(message, settings, openrouter_chat, *found)
                return
        await _respond_to_prompt(message, settings, openrouter_chat, prompt)
        return
    from datetime import datetime
    from zoneinfo import ZoneInfo

    now = datetime.now(ZoneInfo(settings.timezone))
    answer = await reply_for(text, settings, now)
    if answer:
        with reply_ttl(reply_ttl_seconds(text)):
            await message.answer(
                answer,
                parse_mode="HTML",
                link_preview_options=LinkPreviewOptions(is_disabled=True),
            )
    if message.chat.type in {"group", "supergroup"}:
        await delete_user_command(message, message.bot)


@assistant_router.message(
    F.reply_to_message,
    F.text,
    F.chat.type.in_({"private", "group", "supergroup"}),
    StateFilter(None),
)
async def nora_reply_continuation(
    message: Message, settings: Settings, openrouter_chat: OpenRouterChat | None = None,
    db: Database | None = None,
) -> None:
    if openrouter_chat is None or not message.from_user or message.from_user.is_bot:
        return
    if not nora_enabled():
        return
    if parse_trigger(message.text or ""):
        raise SkipHandler
    found = openrouter_chat.continuation_for(message)
    if found is None and openrouter_chat.continuation_for(message, allow_other_user=True) is None:
        return
    error = await assistant_access_error(message.from_user.id, db)
    if error:
        await message.reply(error, parse_mode=None)
    elif found is not None:
        await _respond_to_prompt(message, settings, openrouter_chat, *found)
    elif openrouter_chat.can_read_archive(message):
        await _respond_to_prompt(message, settings, openrouter_chat, message.text or "")


@router.message(
    F.text.func(video_command), F.chat.type.in_({"private", "group", "supergroup"}), StateFilter(None),
)
async def nora_video(message: Message, settings: Settings, pet_video_queue: PetVideoQueue | None = None) -> None:
    user = message.from_user
    if (not user or user.is_bot or message.sender_chat or message.forward_origin or message.via_bot
            or (message.chat.type != "private" and message.chat.id != settings.community_chat_id)):
        return
    if pet_video_queue is not None:
        await pet_video_queue.enqueue(message, video_command(message.text))


@router.message(track_command, F.chat.type.in_({"private", "group", "supergroup"}), StateFilter(None))
async def nora_profile_track(message: Message, db: Database, settings: Settings) -> None:
    await save_from_message(message, db, settings)


_RULES_SECTIONS = (
    ("1. Права и обязанности",
     "1.1. Участник Норы — человек и все принадлежащие ему аккаунты. Правила действуют в общем "
     "чате, Mini App, играх, анонимном чате, профилях и связанных с сообществом личных сообщениях.\n"
     "1.2. Каждый вправе свободно высказываться в пределах правил, рассчитывать на равное "
     "отношение, предлагать изменения, получать объяснения администрации, обжаловать решения и "
     "просить закрепить решение как прецедент.\n"
     "1.3. Каждый обязан уважать права других, не дискриминировать по личным признакам, соблюдать "
     "назначение разделов и сообщать о серьёзных нарушениях.\n"),
    ("2. Общение, спам и материалы",
     "2.1. Запрещены адресные оскорбления, унижение, травля и агрессия. Ненормативная лексика сама "
     "по себе не запрещена. Санкции: предупреждение → мут с предупреждением → бан от 6 суток; за "
     "неспровоцированную агрессию — два мута с предупреждением, затем бан от 6 суток. Угрозы "
     "насилием — бан от 30 суток, при повторе после бана — бессрочно.\n"
     "2.2. Запрещены флуд, спам, несанкционированная реклама, навязчивые коммерческие и интимные "
     "предложения. Флуд: предупреждение → мут с предупреждением → бан от 6 суток. Рассылки и "
     "навязчивые предложения: предупреждение → мут с предупреждением → бессрочный бан; после "
     "прежнего бана — предупреждение → бессрочный бан.\n"
     "2.3. Запрещены откровенно сексуальные материалы, порнография, шокирующие сцены жестокости, "
     "запрещённые законом материалы и контент, нарушающий правила Telegram или создающий "
     "обоснованный риск блокировки Норы. Санкции: два мута с предупреждением → бан от 6 суток; "
     "после прежнего бана — мут с предупреждением → бессрочный бан. Для связанных личных сообщений "
     "вместо мута применяется предупреждение.\n"),
    ("3. Обман и конфиденциальность",
     "3.1. Запрещено выдавать себя за другого человека, включая сотрудников Норы. Санкции: два мута "
     "с предупреждением → бан от 6 суток. Использование чужого образа для обмана — два мута с "
     "предупреждением → бессрочный бан. Обычные псевдонимы и анонимный чат разрешены.\n"
     "3.2. Запрещено намеренно выдавать доказуемо ложные сведения за факты. Санкции: два мута с "
     "предупреждением → бан от 2 суток. Мнения, ошибки и добросовестные споры не считаются "
     "нарушением сами по себе.\n"
     "3.3. Случайное распространение фишинга или вредоносных файлов: мут с предупреждением → бан от "
     "2 суток, после прежнего бана — бессрочно. Намеренное — бессрочный бан.\n"
     "3.4. Запрещены сбор, попытки несанкционированного получения и публикация закрытых личных "
     "данных без согласия человека: адресов, телефонов, документов, переписки и иных "
     "идентифицирующих сведений. Санкция: бан от 6 суток, при повторе после бана — бессрочно. "
     "Доказательства допускается конфиденциально передать администрации.\n"),
    ("4. Игры, репутация и экономика Норы",
     "4.1. Запрещены читы, накрутка рейтингов, печенек, крошек, лайков, репутации и приглашений, "
     "эксплуатация багов ради выгоды, сговор и обход ограничений через дополнительные аккаунты. "
     "Санкции: отмена нечестно полученного результата или начисления, предупреждение, временное "
     "ограничение функции либо бан соразмерно нарушению; за систематический или умышленный "
     "серьёзный обман возможен бессрочный бан.\n"
     "4.2. Репутация — игровая механика, а не инструмент травли. Нельзя организовывать массовые "
     "атаки на репутацию участника. Для общения в основном чате действуют установленный порог "
     "репутации и правила допуска.\n"
     "4.3. Ошибки и уязвимости следует сообщать администрации, не используя их в собственных "
     "интересах. Правила действуют и в анонимном чате; анонимность не освобождает от "
     "ответственности.\n"),
    ("5. Санкции и повторные нарушения",
     "5.1. Предупреждение, мут и бан применяются с учётом состава нарушения, доказательств, тяжести "
     "и повторяемости. Если не указан иной срок, ориентир для мута — 24 часа. Предупреждение "
     "учитывается при повторном нарушении в течение 12 суток; снятие и пересмотр выполняет "
     "администрация. Три действующих предупреждения за разные нарушения — основание для бана от 2 "
     "суток; при прежнем бане срок увеличивается минимум на 2 суток относительно самого длительного "
     "предыдущего. Автоматическая лестница предупреждений бота действует отдельно и может быть "
     "пересмотрена администрацией.\n"
     "5.2. Незнание правил не освобождает от ответственности. Участник считается невиновным до "
     "установления нарушения. Ужесточение не применяется задним числом, смягчение может применяться "
     "к прежним решениям.\n"),
    ("6. Администрация и обжалование",
     "6.1. Владелец, администраторы и модераторы Норы действуют в пределах своих полномочий. Они "
     "обязаны удалять нарушающий правила контент, объяснять решения, обеспечивать равное отношение "
     "и своевременно рассматривать жалобы. Администраторы также поддерживают актуальность правил и "
     "координируют модерацию.\n"
     "6.2. Превышение полномочий, личная месть и необоснованные санкции недопустимы. Возможны "
     "административное предупреждение и лишение роли; при повторе — бессрочное лишение роли.\n"
     "6.3. Решение вступает в силу при его сообщении участнику или оглашении в чате. Жалобу можно "
     "направить в течение 24 часов, указав решение, обстоятельства и доказательства. Вышестоящий "
     "администратор рассматривает её в течение 24 часов с подачи. Повторная кассация не "
     "предусмотрена; в течение 24 часов после её решения можно обратиться к владельцу за надзором. "
     "Владелец вправе рассмотреть жалобу непосредственно.\n"
     "6.4. Для обращения ответьте «Нора жалоба» на сообщение либо откройте личный чат с ботом и "
     "напишите «вопрос». Не публикуйте чужие персональные данные в жалобе публично.\n"),
)


@router.message(command_or_alias("rules"), F.chat.type.in_({"private", "group", "supergroup"}), StateFilter(None))
async def nora_rules(message: Message, settings: Settings) -> None:
    if not message.from_user or message.from_user.is_bot or message.sender_chat:
        return
    if message.chat.type != "private" and message.chat.id != settings.community_chat_id:
        return
    heading = "ПРАВИЛА НОРЫ"
    intro = "Свобода общения, уважение к участникам и честная игра. Раскройте нужный раздел."
    contact = "https://t.me/nora_community_bot"
    rich = InputRichMessage(blocks=[
        InputRichBlockParagraph(text=heading),
        InputRichBlockParagraph(text=intro),
        *(InputRichBlockDetails(summary=title, blocks=[InputRichBlockParagraph(text=p) for p in body.splitlines()])
          for title, body in _RULES_SECTIONS),
        InputRichBlockButtons(buttons=[
            RichMessageButton(text="Обратиться к администрации", url=contact, style="primary"),
        ], align="center"),
    ], skip_entity_detection=True)
    options = {"message_thread_id": message.message_thread_id if message.is_topic_message else None}
    with standalone_rich_message(), reply_ttl(180 if message.chat.type != "private" else None), bot_publication():
        try:
            await message.bot.send_rich_message(message.chat.id, rich_message=rich, **options)
        except (TelegramBadRequest, TelegramNotFound):
            keyboard = InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="Обратиться к администрации", url=contact),
            ]])
            for index, (title, body) in enumerate(_RULES_SECTIONS):
                prefix = f"<b>{heading}</b>\n\n" if index == 0 else ""
                await message.bot.send_message(
                    message.chat.id, f"{prefix}<b>{escape(title)}</b>\n{escape(body)}", parse_mode="HTML",
                    reply_markup=keyboard if index == len(_RULES_SECTIONS) - 1 else None, **options,
                )


class CustomCommand(Filter):
    async def __call__(self, message: Message) -> bool:
        parsed = message_trigger(message)
        if not parsed:
            return False
        view = get_command(parsed[0])
        if view is None or view.kind != "custom" or not view.enabled or not view.reply_text:
            return False
        return view.allows(message.chat.type)


@router.message(CustomCommand(), F.chat.type.in_({"private", "group", "supergroup"}))
async def custom_command(message: Message) -> None:
    parsed = parse_trigger(message.text or message.caption or "")
    if not parsed:
        return
    view = get_command(parsed[0])
    if view is None or not view.reply_text:
        return
    await message.answer(view.reply_text, parse_mode="HTML")
