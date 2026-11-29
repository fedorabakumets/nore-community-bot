"""Private onboarding gate and Mini App access for registered participants."""
from __future__ import annotations

import asyncio
import logging
import os

from aiogram import BaseMiddleware
from aiogram.client.session.middlewares.base import BaseRequestMiddleware
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardMarkup,
    MenuButtonCommands,
    MenuButtonWebApp,
    Message,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

from community_bot.helpers import rank_of_user
from community_bot.keyboards import STYLE_CLOSE, ibtn, kbtn, main_private_keyboard, start_apply_keyboard

logger = logging.getLogger(__name__)


def guest_keyboard():
    return ReplyKeyboardMarkup(keyboard=[[kbtn('Помощь', STYLE_CLOSE)]], resize_keyboard=True, is_persistent=True)


async def miniapp_allowed(db, settings, uid):
    return uid > 0 and (settings.is_owner(uid) or (
        await db.get_user(uid) is not None and not await needs_reapplication(db, uid)
    ))


async def registered_app_allowed(db, settings, uid):
    from community_bot.profile_fields import app_profile_ready

    if not await miniapp_allowed(db, settings, uid):
        return False
    if db.ban_is_active(await db.ban_reset_state(uid)):
        return False
    return app_profile_ready(await db.get_user(uid) or {})


async def needs_reapplication(db, uid):
    return bool(await db.ban_reset_state(uid)) and not await db.has_approved_application(uid)


async def private_allowed(db, settings, uid, *, ban=None):
    if ban is None:
        ban = await db.ban_reset_state(uid)
    if db.ban_is_active(ban):
        return False
    if await db.has_approved_application(uid):
        return True
    return not ban and await rank_of_user(db, settings, uid) > 0


async def private_keyboard(db, settings, uid):
    return main_private_keyboard() if await private_allowed(db, settings, uid) else guest_keyboard()


async def sync_menu(bot, db, settings, uid):
    cache = getattr(bot, '_nora_menu_access', None)
    if cache is None:
        cache = {}
        bot._nora_menu_access = cache
    url = os.getenv('MINIAPP_URL', '').strip()
    allowed = url.startswith('https://') and (
        settings.is_owner(uid) or await db.get_user(uid) is not None
    ) and not db.ban_is_active(await db.ban_reset_state(uid))
    signature = (allowed, url)
    if cache.get(uid) == signature:
        return
    button = MenuButtonWebApp(text='Открыть Нору', web_app=WebAppInfo(url=url)) if allowed else MenuButtonCommands()
    try:
        await bot.set_chat_menu_button(chat_id=uid, menu_button=button)
        cache[uid] = signature
    except (TelegramBadRequest, TelegramForbiddenError):
        pass  # A user who has never opened the private dialog cannot receive a chat-specific menu.


async def configure_private_menus(bot, db, settings):
    try:
        await bot.set_chat_menu_button(menu_button=MenuButtonCommands())
    except TelegramAPIError as error:
        logger.warning("Default private menu refresh failed (%s)", type(error).__name__)
    for user in await db.list_all_users():
        uid = int(user['user_id'])
        if uid <= 0:
            continue
        try:
            try:
                await sync_menu(bot, db, settings, uid)
            except TelegramRetryAfter as error:
                await asyncio.sleep(error.retry_after + 0.1)
                await sync_menu(bot, db, settings, uid)
        except TelegramAPIError as error:
            logger.warning("Participant private menu refresh failed (%s)", type(error).__name__)
        await asyncio.sleep(0.05)


class OnboardingKeyboardMiddleware(BaseRequestMiddleware):
    async def __call__(self, make_request, bot, method):
        markup, uid = getattr(method, 'reply_markup', None), getattr(method, 'chat_id', None)
        db, settings = getattr(bot, 'community_db', None), getattr(bot, 'community_settings', None)
        if isinstance(markup, ReplyKeyboardMarkup) and isinstance(uid, int) and uid > 0 and db and settings:
            if not await private_allowed(db, settings, uid):
                method = method.model_copy(update={'reply_markup': guest_keyboard()})
        return await make_request(bot, method)


class PrivateAccessMiddleware(BaseMiddleware):
    async def __call__(self, handler, event, data):
        message = event.message if isinstance(event, CallbackQuery) else event
        if not getattr(message, 'chat', None) or message.chat.type != 'private' or not event.from_user:
            return await handler(event, data)
        uid = event.from_user.id
        result = await self._dispatch(handler, event, data, message, uid)
        try:
            await sync_menu(data['bot'], data['db'], data['settings'], uid)
        except TelegramAPIError as error:
            logger.warning("Private menu button refresh failed (%s)", type(error).__name__)
        return result

    async def _dispatch(self, handler, event, data, message, uid):
        db, settings, state = data['db'], data['settings'], data.get('state')
        ban = await db.ban_reset_state(uid)
        if db.ban_is_active(ban):
            if state:
                await state.clear()
            text = 'Анкету можно заполнить после разбана.'
            if isinstance(event, CallbackQuery):
                await event.answer(text, show_alert=True)
            else:
                await message.answer(text, reply_markup=guest_keyboard())
            return
        if ban and state and (await state.get_state() or '').startswith('ApplicationForm:'):
            if (await state.get_data()).get('ban_version') != ban['version']:
                await state.clear()
        if await private_allowed(db, settings, uid, ban=ban):
            return await handler(event, data)
        current = (await state.get_state() if state else '') or ''
        if isinstance(event, CallbackQuery):
            action = event.data or ''
            allowed = action in {
                'start:apply', 'menu:apply', 'menu:question', 'flow:cancel', 'flow:restart', 'ui:close',
                'application:skip-photo',
            }
            allowed |= not ban and action.startswith('birthday:claim:')
            allowed |= action.startswith('updates:page:')
            # City buttons are part of the application flow, before admission.
            # Keep the exception limited to the active city step.
            allowed |= current == 'ApplicationForm:city' and action.startswith('appcity:')
            if allowed:
                return await handler(event, data)
            await event.answer('Сначала заполни анкету и дождись одобрения.', show_alert=True)
        else:
            text = (event.text or '').strip().casefold()
            command = text.split('@', 1)[0].split(' ', 1)[0]
            if text in {'помощь', 'хелп'} or command in {'/help', '/commands'}:
                pending = await db.has_pending_application(uid)
                guide = 'Анкета на проверке. Решение придёт сюда.' if pending else (
                    'Заполни анкету для возвращения в чат.' if ban else
                    'Приложение можно открыть сразу. Для входа в общий чат подай заявку.'
                )
                await event.answer(
                    f'{guide} Если нужна помощь, напиши поддержке.',
                    reply_markup=InlineKeyboardMarkup(inline_keyboard=[
                        *start_apply_keyboard(pending=pending, open_app=not ban).inline_keyboard,
                        [ibtn('Написать поддержке', 'menu:question', STYLE_CLOSE)],
                    ]),
                )
                await event.answer('Помощь всегда здесь.', reply_markup=guest_keyboard())
                return
            if command in {'/start', '/apply'} or text in {'старт', 'анкета', '📝 заполнить анкету'}:
                return await handler(event, data)
            if event.photo and (not current or current.startswith('ApplicationForm:')):
                pending = await db.pending_application_photo_status(uid)
                if pending:
                    if current:
                        await state.clear()
                    data['application_photo_target'] = pending
                    return await handler(event, data)
            blocked_nav = text in {'📋 меню', '🛒 магазин', '💼 кошелёк', '🎫 тикет', '👤 мой профиль',
                                   'магазин', 'кошелек', 'кошелёк', 'профиль', 'меню'}
            if current.startswith(('ApplicationForm:', 'TicketForm:')) and not blocked_nav:
                if not text.startswith('/') or command == '/close' and current.startswith('TicketForm:'):
                    return await handler(event, data)
        answer = message.answer if isinstance(message, Message) else (
            lambda text, **kwargs: data['bot'].send_message(uid, text, **kwargs)
        )
        pending = await db.has_pending_application(uid)
        body = 'Анкета на проверке. Решение придёт сюда.' if pending else (
            'Заполни анкету для возвращения в чат.' if ban else 'Открой приложение Норы, чтобы продолжить.'
        )
        markup = start_apply_keyboard(pending=pending, open_app=not ban)
        if markup.inline_keyboard:
            await answer(body, reply_markup=markup)
        await answer('Помощь всегда здесь.' if markup.inline_keyboard else body, reply_markup=guest_keyboard())


class ProfileAccessMiddleware(BaseMiddleware):
    """The same profile gate for customer actions in Telegram, including old buttons."""
    async def __call__(self, handler, event, data):
        from community_bot.aliases import message_trigger
        from community_bot.profile_fill import profile_is_complete

        if not event.from_user:
            return await handler(event, data)
        if isinstance(event, CallbackQuery):
            action = event.data or ''
            gated = action.startswith(('shop:', 'rsvp:', 'rsvpj:', 'evpay:', 'evpaygo:', 'evpayyes:'))
            gated |= action in {'menu:shop'}
            gated &= action not in {'shop:close'}
        elif isinstance(event, Message):
            parsed = message_trigger(event)
            gated = bool(parsed and parsed[0] in {'shop', 'store', 'buycookies', 'gift'})
            gated |= event.chat.type == 'private' and event.text == '🛒 Магазин'
        else:
            gated = False
        if isinstance(event, Message) and data.get('state'):
            flow = await data['state'].get_data()
            gated |= bool(flow.get('purchase_intent'))
        if isinstance(event, CallbackQuery) and (event.data or '').startswith('rsvp:'):
            if await data['db'].has_event_rsvp(event.data.split(':', 1)[1], event.from_user.id):
                gated = False  # Existing participants must retain access to withdrawal/refund.
        if gated:
            user = await data['db'].get_user(event.from_user.id)
            if not user or not profile_is_complete(user):
                text = ('Заполни профиль на 100%: имя, дата рождения, увлечения, описание и фото. '
                        'Затем откроются магазин и события.')
                if isinstance(event, CallbackQuery):
                    await event.answer(text, show_alert=True)
                else:
                    await event.answer(text)
                return
        return await handler(event, data)
