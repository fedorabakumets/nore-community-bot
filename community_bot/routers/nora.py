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
    InputRichBlockDivider,
    InputRichBlockParagraph,
    InputRichBlockSectionHeading,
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


_RULES_CHAPTERS = (
    (
        "1. ПРАВА И ОБЯЗАННОСТИ УЧАСТНИКОВ",
        (
            (
                "∴ Участник Норы — физическое лицо и совокупность принадлежащих ему аккаунтов, "
                "используемых в сообществе."
            ),
            (
                "∴ Сообщество Норы — основной чат, Mini App, игры, профили, анонимный чат и "
                "связанные с ними взаимодействия участников."
            ),
        ),
        (
            (
                "§ Права участников",
                (
                    "1.1. Каждый участник Норы имеет право:",
                    "1.1.1. На свободу слова в пределах установленных правил и их духа.",
                    "1.1.2. На равное отношение со стороны других участников и администрации.",
                    "1.1.3. Предлагать изменения правил, условий общения и развития Норы.",
                    "1.1.4. Запрашивать разъяснения о модерации, администрировании и управлении сообществом.",
                    "1.1.5. Обжаловать решения модераторов и администраторов, обращаться за надзором.",
                    "1.1.6. Ходатайствовать о признании решения администрации прецедентом.",
                ),
            ),
            (
                "§ Обязанности участников",
                (
                    "1.2. Каждый участник Норы обязан:",
                    "1.2.1. Не нарушать права других участников.",
                    (
                        "1.2.2. Уважать других независимо от происхождения, пола, возраста, "
                        "убеждений и иных личных признаков."
                    ),
                    "1.2.3. Соблюдать назначение тематических разделов.",
                    "1.2.4. Соблюдать настоящий свод правил.",
                    "1.2.5. Сообщать администрации о серьёзных нарушениях.",
                ),
            ),
        ),
    ),
    (
        "2. ОГРАНИЧЕНИЯ НА СВОБОДУ СЛОВА",
        (
            "∴ Предупреждение учитывается в течение 12 суток; срок контролируется администрацией.",
            "∴ Если не указан иной срок, мут назначается на одни сутки.",
        ),
        (
            (
                "§ Принципы общения",
                (
                    "2.1. Запрещены следующие формы неуважительного обращения:",
                    "2.1.1. Прямые и косвенные оскорбления.",
                    "2.1.2. Унижение чести и достоинства, травля.",
                    "2.1.3. Адресная ненормативная лексика в оскорбительном контексте.",
                    (
                        "☛ Санкция за 2.1.1–2.1.3: предупреждение, затем мут с предупреждением, "
                        "затем бан не менее чем на шесть суток."
                    ),
                    "2.1.4. Неспровоцированная агрессия.",
                    "☛ Санкция: два мута с предупреждением, затем бан не менее чем на шесть суток.",
                    "2.1.5. Угрозы насилием.",
                    "☛ Санкция: бан не менее чем на 30 суток; при повторе после бана — бессрочный бан.",
                    "∴ Ненормативная лексика сама по себе не является нарушением.",
                ),
            ),
            (
                "§ Рассылки и спам",
                (
                    "2.2. Запрещается:",
                    "2.2.1. Публиковать однотипные сообщения в большом количестве.",
                    "☛ Санкция: предупреждение, затем мут с предупреждением, затем бан от шести суток.",
                    "2.2.2. Распространять в чате или личных сообщениях участникам:",
                    "2.2.2.а. Несогласованную рекламу.",
                    "2.2.2.б. Непрошенные коммерческие предложения.",
                    "2.2.2.в. Непрошенные предложения интимного характера.",
                    (
                        "☛ Санкция за 2.2.2: предупреждение, затем мут с предупреждением, затем "
                        "бессрочный бан; после прежнего бана — предупреждение, затем бессрочный бан."
                    ),
                ),
            ),
            (
                "§ Материалы, ставящие под угрозу Нору",
                (
                    "2.3. Запрещается распространять в Норе и связанных личных сообщениях:",
                    "2.3.1. Порнографические и откровенно сексуальные материалы.",
                    "2.3.2. Сцены жестокости, насилия и намеренно шокирующие изображения.",
                    "2.3.3. Материалы, распространение которых запрещено законом.",
                    (
                        "2.3.4. Контент, нарушающий правила Telegram или создающий обоснованный "
                        "риск блокировки сообщества."
                    ),
                    (
                        "☛ Санкция за 2.3: два мута с предупреждением, затем бан от шести суток; "
                        "после прежнего бана — мут с предупреждением, затем бессрочный бан. Для "
                        "связанных личных сообщений мут заменяется предупреждением."
                    ),
                ),
            ),
            (
                "§ Имперсонация и мошенничество",
                (
                    "2.4. Запрещается:",
                    "2.4.1. Выдавать себя за другого человека, в том числе за представителя администрации.",
                    "☛ Санкция: два мута с предупреждением, затем бан от шести суток.",
                    "2.4.2. Использовать чужое имя или образ для обмана и манипуляции.",
                    "☛ Санкция: два мута с предупреждением, затем бессрочный бан.",
                    "2.4.3. Намеренно распространять доказуемо ложные сведения под видом фактов.",
                    "☛ Санкция: два мута с предупреждением, затем бан от двух суток.",
                    "2.4.4. Ненамеренно распространять фишинговые ссылки, вредоносные файлы и скрипты.",
                    "☛ Санкция: мут с предупреждением, затем бан от двух суток; после прежнего бана — бессрочно.",
                    "2.4.5. Намеренно распространять фишинговые ссылки, вредоносные файлы и скрипты.",
                    "☛ Санкция: бессрочный бан.",
                    (
                        "∴ Псевдонимы, анонимность, личные мнения и добросовестные ошибки сами по "
                        "себе не являются нарушениями."
                    ),
                ),
            ),
            (
                "§ Конфиденциальность",
                (
                    "2.5. Запрещается:",
                    "2.5.1. Нарушать конфиденциальность личной информации других участников.",
                    (
                        "2.5.2. Распространять непубличные телефоны, адреса, документы, переписку и "
                        "иные личные данные без согласия всех идентифицируемых лиц."
                    ),
                    "2.5.3. Пытаться получить доступ к таким данным без согласия соответствующих лиц.",
                    "☛ Санкция за 2.5: бан от шести суток; после прежнего бана — бессрочный бан.",
                    "∴ Доказательства нарушений можно конфиденциально передавать администрации.",
                ),
            ),
            (
                "§ Общий рецидив",
                (
                    (
                        "2.6. Накопление трёх действующих предупреждений за разные нарушения, если "
                        "не применима специальная санкция за повторное нарушение, считается общим "
                        "рецидивом."
                    ),
                    (
                        "☛ Санкция: бан от двух суток; после прежнего бана — срок минимум на двое "
                        "суток больше наиболее длительного предыдущего."
                    ),
                    (
                        "∴ Действующая автоматическая лестница предупреждений бота может быть "
                        "пересмотрена администрацией."
                    ),
                ),
            ),
            (
                "§ Игры, экономика и репутация",
                (
                    "2.7. Запрещается:",
                    "2.7.1. Использовать читы, сговор и обход игровых ограничений.",
                    "2.7.2. Накручивать рейтинги, печеньки, крошки, лайки, репутацию и приглашения.",
                    "2.7.3. Использовать ошибки и уязвимости для получения выгоды.",
                    (
                        "2.7.4. Организовывать массовые атаки на репутацию участников или обходить "
                        "ограничения через дополнительные аккаунты."
                    ),
                    (
                        "☛ Санкция за 2.7: отмена нечестно полученных результатов и начислений, "
                        "предупреждение, ограничение функции или бан соразмерно нарушению; за "
                        "серьёзный умышленный или систематический обман возможен бессрочный бан."
                    ),
                    (
                        "∴ В анонимном чате действуют те же правила. Для доступа к общему чату "
                        "применяются правила допуска и порог репутации."
                    ),
                ),
            ),
        ),
    ),
    (
        "3. МОДЕРАЦИЯ И АДМИНИСТРИРОВАНИЕ",
        (
            (
                "∴ Администрация Норы — владелец сообщества, администраторы и модераторы, "
                "действующие в пределах предоставленных полномочий."
            ),
            "∴ Порядок полномочий: владелец → администраторы → модераторы.",
        ),
        (
            (
                "§ Обязанности администрации",
                (
                    "3.1. Модераторы и администраторы обязаны:",
                    "3.1.1. Удалять материалы, нарушающие правила.",
                    "3.1.2. Контролировать соблюдение правил и применять предусмотренные санкции.",
                    "3.1.3. Уведомлять участников о нарушениях и объяснять принятые решения.",
                    "3.1.4. Обеспечивать равные условия для всех участников.",
                    "3.1.5. Своевременно рассматривать жалобы и обращения.",
                ),
            ),
            (
                "§ Обязанности администраторов",
                (
                    "3.2. Администраторы обязаны:",
                    "3.2.1. Обеспечивать ясность, непротиворечивость и актуальность правил.",
                    "3.2.2. Разъяснять и толковать положения правил.",
                    "3.2.3. Координировать работу модераторов.",
                    "3.2.4. Обеспечивать развитие и самостоятельность Норы.",
                ),
            ),
            (
                "§ Ответственность администрации",
                (
                    (
                        "3.3. Администрация наделяется только полномочиями, необходимыми для "
                        "выполнения обязанностей. Превышение полномочий, личная месть и "
                        "необоснованные санкции запрещены."
                    ),
                    (
                        "☛ Санкция: административное предупреждение и лишение управленческой роли; "
                        "при повторе — бессрочное лишение роли."
                    ),
                ),
            ),
        ),
    ),
    (
        "4. ПРИМЕНИМОСТЬ ПРАВИЛ",
        (

        ),
        (
            (
                "§ Общие положения",
                (
                    "4.1. Незнание или игнорирование правил не освобождает от ответственности.",
                    (
                        "4.2. Участник считается невиновным, пока нарушение не будет установлено на "
                        "основании доказательств."
                    ),
                    (
                        "4.3. Ужесточение правил не имеет обратной силы; смягчение может "
                        "применяться к ранее вынесенным решениям."
                    ),
                ),
            ),
        ),
    ),
    (
        "5. ДЕЛОПРОИЗВОДСТВО, КАССАЦИЯ И НАДЗОР",
        (

        ),
        (
            (
                "§ Делопроизводство",
                (
                    "5.1.1. Член администрации принимает решения о нарушении правил в пределах своих полномочий.",
                    "5.1.2. Решение вступает в силу с момента его оглашения в чате или уведомления участника.",
                ),
            ),
            (
                "§ Кассация",
                (
                    (
                        "5.2.1. Каждый действующий или бывший участник вправе обжаловать решение "
                        "вышестоящему администратору."
                    ),
                    "5.2.2. Жалоба подаётся не позднее 24 часов с момента вынесения решения.",
                    "5.2.3. Жалоба рассматривается в течение 24 часов с момента подачи.",
                    "5.2.4. Повторная кассация кассационного решения не предусмотрена.",
                    "5.2.5. Владелец Норы вправе заменить кассацию надзором.",
                ),
            ),
            (
                "§ Надзор",
                (
                    (
                        "5.3.1. Каждый действующий или бывший участник вправе обратиться к "
                        "владельцу Норы за пересмотром кассационного решения в течение 24 часов "
                        "после его вынесения."
                    ),
                    (
                        "5.3.2. Для подачи жалобы ответьте на сообщение «Нора жалоба» либо напишите "
                        "«вопрос» боту в личные сообщения."
                    ),
                ),
            ),
        ),
    ),
)


_RULES_HEADING = "СВОД ПРАВИЛ НОРЫ"


def _rules_paragraph(line: str) -> InputRichBlockParagraph:
    if line.startswith(("∴", "☛")):
        return InputRichBlockParagraph(text={"type": "italic", "text": line})
    number, separator, content = line.partition(" ")
    if separator and number[0].isdigit():
        return InputRichBlockParagraph(text=[{"type": "bold", "text": number}, " " + content])
    return InputRichBlockParagraph(text=line)


def build_rules_rich(contact: str) -> InputRichMessage:
    blocks = [InputRichBlockSectionHeading(text=_RULES_HEADING, size=1)]
    for title, definitions, groups in _RULES_CHAPTERS:
        blocks.extend([
            InputRichBlockDivider(),
            InputRichBlockSectionHeading(text=title, size=2),
            *(_rules_paragraph(line) for line in definitions),
            *(InputRichBlockDetails(summary=name, blocks=[_rules_paragraph(line) for line in rows])
              for name, rows in groups),
        ])
    blocks.append(InputRichBlockButtons(buttons=[
        RichMessageButton(text="Обратиться к администрации", url=contact, style="primary"),
    ], align="center"))
    return InputRichMessage(blocks=blocks, skip_entity_detection=True)


def _rules_html_chapters():
    for title, definitions, groups in _RULES_CHAPTERS:
        parts = [f"<b>{escape(title)}</b>"]
        parts.extend(f"<i>{escape(line)}</i>" for line in definitions)
        for name, rows in groups:
            parts.append(f"<b>{escape(name)}</b>")
            for line in rows:
                if line.startswith(("∴", "☛")):
                    parts.append(f"<i>{escape(line)}</i>")
                else:
                    number, _, content = line.partition(" ")
                    parts.append(f"<b>{escape(number)}</b> {escape(content)}")
        # Chapter 2 may exceed Telegram's plain-message limit; split at paragraph boundaries.
        chunk = ""
        for part in parts:
            if len(chunk) + len(part) + 2 > 3500:
                yield chunk
                chunk = ""
            chunk += ("\n\n" if chunk else "") + part
        if chunk:
            yield chunk


@router.message(command_or_alias("rules"), F.chat.type.in_({"private", "group", "supergroup"}), StateFilter(None))
async def nora_rules(message: Message, settings: Settings) -> None:
    if not message.from_user or message.from_user.is_bot or message.sender_chat:
        return
    if message.chat.type != "private" and message.chat.id != settings.community_chat_id:
        return
    contact = "https://t.me/nora_community_bot"
    options = {"message_thread_id": message.message_thread_id if message.is_topic_message else None}
    with standalone_rich_message(), reply_ttl(180 if message.chat.type != "private" else None), bot_publication():
        try:
            await message.bot.send_rich_message(message.chat.id, rich_message=build_rules_rich(contact), **options)
        except (TelegramBadRequest, TelegramNotFound):
            keyboard = InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(text="Обратиться к администрации", url=contact),
            ]])
            chunks = list(_rules_html_chapters())
            for index, body in enumerate(chunks):
                prefix = f"<b>{_RULES_HEADING}</b>\n\n" if index == 0 else ""
                await message.bot.send_message(
                    message.chat.id, prefix + body, parse_mode="HTML",
                    reply_markup=keyboard if index == len(chunks) - 1 else None, **options,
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
