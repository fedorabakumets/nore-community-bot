"""Same-process Mini App: Telegram-signed identity, shared economy, no browser secrets."""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import time
from datetime import datetime
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryFile
from urllib.parse import parse_qsl
from zoneinfo import ZoneInfo

from aiogram.exceptions import TelegramAPIError
from aiohttp import ClientError, web

from community_bot.config import COOKIE_PAYMENT_QR
from community_bot.database import Database

ROOT = Path(__file__).parent / 'web'
ASSETS = Path(__file__).parent.parent / 'assets'
AVATAR_MAX_MB = 64
AVATAR_MAX_BYTES = AVATAR_MAX_MB * 1024 * 1024



async def gift_animation(request):
    sku = request.match_info.get('sku', '')
    if sku not in {'heels', 'noodles', 'toilet'}:
        raise web.HTTPNotFound()
    return web.FileResponse(ROOT / 'gift-art' / (sku + '.tgs'), headers={
        'Content-Type': 'application/json', 'Content-Encoding': 'gzip',
        'Cache-Control': 'public, max-age=86400',
    })


def validate_init_data(raw: str, token: str, now: float | None = None) -> dict:
    if not raw or len(raw) > 8192:
        raise ValueError('Откройте приложение из Telegram')
    pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True)
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError('Некорректная авторизация')
    received = data.pop('hash', '')
    check = '\n'.join(f'{k}={v}' for k, v in sorted(data.items()))
    secret = hmac.new(b'WebAppData', token.encode(), hashlib.sha256).digest()
    digest = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(digest, received):
        raise ValueError('Подпись Telegram не совпадает')
    age = (time.time() if now is None else now) - int(data.get('auth_date', '0'))
    if not -30 <= age <= 3600:
        raise ValueError('Вход устарел. Закройте и откройте приложение')
    user = json.loads(data['user'])
    if not isinstance(user, dict):
        raise ValueError('Некорректный пользователь')
    if type(user.get('id')) is not int or user['id'] <= 0 or user.get('is_bot'):
        raise ValueError('Некорректный пользователь')
    return user


@web.middleware
async def protection(request, handler):
    try:
        if request.path.startswith('/api/'):
            raw = request.headers.get('Authorization', '').removeprefix('tma ')
            try:
                request['actor'] = validate_init_data(raw, request.app['settings'].bot_token)
            except (ValueError, KeyError, TypeError, json.JSONDecodeError):
                return web.json_response(
                    {'error': 'Откройте приложение из меню Норы в Telegram'},
                    status=401, headers={'Cache-Control': 'no-store'},
                )
            from community_bot.access import private_allowed

            db, settings, uid = request.app['db'], request.app['settings'], request['actor']['id']
            path = request.path
            ban = await db.ban_reset_state(uid)
            if ban and not await private_allowed(db, settings, uid, ban=ban):
                if path not in {'/api/me', '/api/application', '/api/cities'}:
                    return web.json_response({'error': 'Раздел откроется после одобрения анкеты'},
                                             status=403, headers={'Cache-Control': 'no-store'})
                request['application_ban'] = ban
            elif path not in {'/api/me', '/api/cities', '/api/register', '/api/application', '/api/chess'} and (
                not path.startswith('/api/chess/')
            ):
                from community_bot.profile_fields import app_profile_ready

                registered = await db.get_user(uid)
                if not app_profile_ready(registered or {}):
                    return web.json_response(
                        {'error': 'Сначала зарегистрируйся в Норе'},
                        status=403, headers={'Cache-Control': 'no-store'},
                    )
        from community_bot.group_message_close import group_message_actors

        with group_message_actors(request.get('actor', {}).get('id', 0)):
            response = await handler(request)
        if (request.path in {'/api/sea', '/api/mafia', '/api/community'}
            or request.path.startswith(('/api/sea/', '/api/mafia/'))) and (
            response.content_type == 'application/json' and response.status < 400
        ):
            from community_bot.role_prefixes import decorate_game_people

            payload = await decorate_game_people(request.app['db'], request.app['settings'], json.loads(response.body))
            response.body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
    except web.HTTPRequestEntityTooLarge:
        if request.path == '/api/profile/avatar':
            limit = f'Фотография должна быть не больше {AVATAR_MAX_MB} МБ'
        elif request.path.startswith(('/api/admin', '/api/events/upload', '/api/profile/avatar/video')):
            limit = 'Файл должен быть не больше 20 МБ'
        else:
            limit = 'Слишком большой запрос'
        response = web.json_response({'error': limit}, status=413)
    except ValueError as error:
        if request.path.startswith('/api/events/'):
            from pydantic import ValidationError

            if isinstance(error, ValidationError):
                import logging

                logging.getLogger(__name__).warning(
                    'Event API validation failed on %s (%s)', request.path, type(error).__name__,
                )
                message = 'Не удалось подготовить сообщение мероприятия. Проверь медиа и настройки публикации'
            else:
                message = str(error) or 'Проверь настройки мероприятия'
            response = web.json_response({'error': message}, status=400)
        elif request.path.startswith(('/api/shop/', '/api/pet/', '/api/wallet/', '/api/notices',
                                    '/api/nora-game', '/api/friends', '/api/mafia', '/api/rocket',
                                    '/api/sea', '/api/durak', '/api/barricade', '/api/dot/', '/api/poker/',
                                    '/api/games/', '/api/seasonal',
                                    '/api/people', '/api/presence', '/api/community', '/api/story/', '/api/burrow')):
            return web.json_response({'error': str(error) or 'Проверь данные покупки'}, status=400,
                                     headers={'Cache-Control': 'no-store'})
        else:
            response = web.json_response(
                {'error': 'Проверь поля профиля'}, status=400,
            )
    except (KeyError, TypeError, json.JSONDecodeError):
        response = web.json_response({'error': 'Проверьте данные запроса'}, status=400)
    if request.path.startswith('/inline-icons/v1/'):
        response.headers['Cache-Control'] = 'public, max-age=86400, immutable'
    elif request.path.startswith('/telegram-gift-art/'):
        response.headers['Cache-Control'] = 'public, max-age=900'
    elif not request.path.startswith('/music-art/'):
        response.headers['Cache-Control'] = ('public, max-age=86400, immutable'
                                         if request.path.startswith('/seasonal/media/')
                                         else 'no-store' if request.path.startswith('/api/') else 'no-cache')
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['Content-Security-Policy'] = (
        "default-src 'self'; script-src 'self' https://telegram.org https://www.youtube.com https://s.ytimg.com; "
        "style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; "
        "media-src 'self' blob: https:; connect-src 'self' wss: ws:; "
        "frame-src 'self' https://www.youtube.com; font-src 'self'; base-uri 'none'; "
        "frame-ancestors https://web.telegram.org https://*.telegram.org"
    )
    if request.path.startswith('/uno-renderer/'):
        response.headers['Content-Security-Policy'] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; connect-src 'self'; media-src 'self'; "
            "font-src 'self'; frame-src 'none'; base-uri 'none'; "
            "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org"
        )
    return response


async def actor(request):
    u = request['actor']
    return await request.app['db'].ensure_user(u['id'], u.get('username'), u.get('first_name', 'Участник'))


async def application_onboarding(db, uid, ban):
    if db.ban_is_active(ban):
        return {'status': 'blocked'}
    if await db.has_pending_application(uid):
        return {'status': 'pending'}
    user = await db.get_user(uid) or {}
    return {'status': 'form', 'ban_version': ban.get('version'),
            'name': user.get('profile_name') or '', 'birth_date': user.get('birth_date') or ''}


async def submit_application(request):
    from community_bot.access import private_allowed
    from community_bot.profile_fields import validate_profile_fields
    from community_bot.routers.private import notify_application_reviewers

    db, settings = request.app['db'], request.app['settings']
    uid = request['actor']['id']
    ban = request.get('application_ban')
    if ban is None:
        ban = await db.ban_reset_state(uid)
    if await private_allowed(db, settings, uid, ban=ban):
        return web.json_response({'status': 'admitted'})
    onboarding = await application_onboarding(db, uid, ban)
    if onboarding['status'] != 'form':
        return web.json_response(onboarding)

    try:
        body = await request.json()
        if not isinstance(body, dict) or set(body) - {'name', 'birth_date', 'ban_version'}:
            raise ValueError('В анкете нужны только имя и дата рождения. Открой форму заново.')
        if body.get('ban_version') != ban.get('version'):
            return web.json_response({'error': 'Условия доступа изменились. Открой анкету заново.'}, status=409)
        fields = validate_profile_fields({'profile_name': body.get('name'), 'birth_date': body.get('birth_date')})
        answers = {'name': fields['profile_name'], 'birth_date': fields['birth_date']}
    except (ValueError, TypeError) as error:
        message = str(error) if not isinstance(error, (json.JSONDecodeError, TypeError)) else 'Проверь ответы в анкете.'
        return web.json_response({'error': message}, status=400)

    await actor(request)
    application_id = await db.create_application(uid, answers, ban_version=ban.get('version'))
    if not application_id:
        # A second browser tab may have completed the same application first.
        if await db.has_approved_application(uid):
            return web.json_response({'status': 'admitted'})
        onboarding = await application_onboarding(db, uid, await db.ban_reset_state(uid))
        if onboarding['status'] != 'form':
            return web.json_response(onboarding)
        return web.json_response({'error': 'Условия доступа изменились. Открой анкету заново.'}, status=409)
    await notify_application_reviewers(
        request.app['bot'], settings, application_id, uid, request['actor'].get('username'), answers,
    )
    return web.json_response({'status': 'pending'})


async def app_tour(request):
    """Versioned, account-wide acknowledgement of the Mini App walkthrough."""
    db = request.app['db']
    key = f"miniapp:tour:v1:{request['actor']['id']}"
    if request.method == 'POST':
        await db.set_bot_state(key, '1')
        return web.json_response({'seen': True})
    return web.json_response({'seen': await db.get_bot_state(key) == '1'})


def _owner_welcome_key(settings, uid):
    if uid == getattr(settings, 'owner_id', None) and settings.is_owner(uid):
        return f'miniapp:owner-welcome:2026-12-09:{uid}'
    return None


async def owner_welcome_preview(request):
    """Acknowledge the primary owner's one-time welcome preview; no profile writes."""
    db, settings, uid = request.app['db'], request.app['settings'], request['actor']['id']
    key = _owner_welcome_key(settings, uid)
    if not key:
        raise web.HTTPForbidden()
    await db.set_bot_state(key, '1')
    return web.json_response({'ok': True})


def _public_updates():
    from community_bot.updates import UPDATES

    # Staff notes never go into the public preview.
    return [{'number': item.number, 'title': item.title, 'summary': item.summary,
             'intro': item.article_intro or item.summary,
             'sections': [{'heading': section.heading, 'body': section.body, 'example': section.example}
                          for section in item.sections],
             'details': list(item.details) if item.details else []}
            for item in reversed(UPDATES[-5:])]


def _app_preview(user, entry, *, needs_review=False):
    from community_bot.profile_fields import profile_age
    from community_bot.profile_fill import profile_fill_percent

    registration = {
        'name': user.get('profile_name') or '',
        'suggested_name': user.get('telegram_name') or '',
        'birth_date': user.get('birth_date') or '',
        'age': profile_age(user),
        'city': user.get('city') or '',
    }
    return web.json_response({
        'preview': True,
        'needs_review': needs_review,
        'user': {key: user.get(key) for key in ('profile_name', 'telegram_name')},
        'profile': {'fill_percent': profile_fill_percent(user)},
        'registration_required': {**registration, **entry} if not needs_review else None,
        'home': {'news': _public_updates(), **entry},
    })


async def overview(request):
    from community_bot.access import private_allowed
    from community_bot.onboarding_invites import request_link

    db, settings = request.app['db'], request.app['settings']
    if 'application_ban' in request:
        uid, ban = request['actor']['id'], request['application_ban']
        onboarding = await application_onboarding(db, uid, ban)
        if onboarding['status'] == 'blocked':
            return web.json_response({'onboarding': onboarding})
        return _app_preview(await db.get_user(uid) or {}, {'onboarding': onboarding}, needs_review=True)

    from community_bot.burrow_feed import MAX_LENGTH, PRICE, page
    from community_bot.cabinet_api import pet_data, wallet_data
    from community_bot.pet_companion import companion_data
    from community_bot.shop_api import shop_data

    user = await actor(request)
    from community_bot.profile_fields import app_profile_ready, profile_age

    uid = user['user_id']
    ban = await db.ban_reset_state(uid)
    can_request_entry = await private_allowed(db, settings, uid, ban=ban)
    if can_request_entry:
        community_entry = {'community_url': await request_link(request.app.get('bot'), settings)}
    else:
        community_entry = {'onboarding': await application_onboarding(db, uid, ban)}
    if not app_profile_ready(user):
        return _app_preview(user, community_entry)
    pet = await pet_data(db, user, development=True)
    user = await db.get_user(user['user_id'])
    if pet:
        pet.update(await companion_data(db, settings, user, pet, private_access=can_request_entry))
    shop = await shop_data(db, user, settings)
    from community_bot.events_api import allowed, public_events
    from community_bot.poker_dec26 import meeting_announcement

    events = await public_events(db, user['user_id'])
    for product in shop['products']:
        if product['sku'] == 'event_pass':
            product.update(price=events[0]['price'] if events else None, buyable=bool(events),
                           description=events[0]['title'] if events else 'Следи за анонсами в сообществе',
                           reason='' if events else 'Сейчас нет опубликованного мероприятия')
    from community_bot.domain import reputation_tier
    from community_bot.helpers import effective_role, role_title, user_permissions
    from community_bot.permissions import (
        PERM_ADMIN_PANEL,
        PERM_DICE_ACCESS,
        PERM_STAFF_CHAT_ACCESS,
        role_has_permission,
    )
    from community_bot.profile_fields import profile_revision
    from community_bot.profile_fill import profile_block_states, profile_fill_percent, reputation_cap
    from community_bot.uno_api import UNO_ROLES

    tier = reputation_tier(int(user['reputation']), settings.restricted_reputation_threshold)
    today = datetime.now(ZoneInfo(getattr(settings, 'timezone', 'Europe/Moscow'))).date()
    used = await db.reputation_actions_today(user['user_id'], today)
    role = await effective_role(db, settings, user['user_id'])
    from community_bot.music_library import saved_track_summary
    from community_bot.profile_theme import appearance
    from community_bot.profile_track import get_track
    from community_bot.role_prefixes import prefix_for

    likes, theme = await appearance(db, user['user_id'])
    stats = {
        'likes': likes, 'theme': theme,
        'shield_expires_at': await db.hate_shield_expiry(user['user_id']),
        'prefix': await prefix_for(db, settings, user['user_id']),
        'fill_percent': profile_fill_percent(user), 'reputation_cap': reputation_cap(user),
        'tier': tier.label, 'discount': tier.discount, 'daily_actions': tier.daily_actions,
        'ai_daily_requests': tier.ai_daily_requests,
        'actions_used': used, 'actions_left': max(0, tier.daily_actions - used), 'can_minus': tier.can_minus,
        'role': await role_title(db, role), 'timezone': getattr(settings, 'timezone', 'Europe/Moscow'),
        'blocks': [{'title': label, 'filled': filled} for _, label, filled in profile_block_states(user)],
    }
    from community_bot.domain import reputation_tier as tier_for

    levels = [{'label': label, 'range': span, 'discount': tier_for(value).discount,
               'daily_actions': tier_for(value).daily_actions, 'can_minus': tier_for(value).can_minus,
               'ai_daily_requests': tier_for(value).ai_daily_requests}
              for value, label, span in [
                  (49, 'Ограничен', 'ниже 50'),
                  (50, 'Бронза', '50–69'),
                  (70, 'Серебро', '70–89'),
                  (90, 'Золото', '90–100'),
              ]]
    history = await db.list_transactions(user['user_id'], 4)
    permissions = await user_permissions(db, settings, user['user_id'])
    from community_bot.economy import describe_transactions

    welcome_key = _owner_welcome_key(settings, uid)
    return web.json_response({
        'owner_welcome_preview': bool(welcome_key and await db.get_bot_state(welcome_key) != '1'),
        'user': {k: user.get(k) for k in ('user_id', 'telegram_name', 'profile_name', 'username',
                                        'cookies', 'cookie_debt', 'reputation', 'profile_bio',
                                        'birth_date', 'city', 'tg_channel_url', 'twitch_url',
                                        'warnings', 'profile_private',
                                        'hate_shields', 'hate_immunity_until')} | {'age': profile_age(user)},
        'staff_chat_available': role_has_permission(permissions, PERM_STAFF_CHAT_ACCESS),
        'uno_available': role in UNO_ROLES,
        'beta_games_available': role_has_permission(permissions, PERM_DICE_ACCESS),
        'admin_available': role_has_permission(permissions, PERM_ADMIN_PANEL),
        'moderation_guide_available': role in {'moderator', 'admin', 'owner'},
        'levels': levels,
        'profile': stats, 'revision': profile_revision(user),
        'profile_track': await saved_track_summary(db, user['user_id'], await get_track(db, user['user_id'])),
        'privacy_owned': await db.owns_profile_privacy(user['user_id']),
        'can_edit_video_avatar': (await db.feature_enabled('profile_video')
                                  and await db.owns_video_avatar(user['user_id'])),
        'has_avatar': bool(user.get('avatar_file_id')), 'avatar_video': user.get('avatar_media_type') == 'video',
        **shop, 'pet': pet, 'wallet': await wallet_data(db, settings, user),
        'unread_notices': await db.notify_unread_count(user['user_id']), 'events': events,
        'events_admin': await allowed(db, settings, user['user_id']),
        'home': {'news': _public_updates(), **community_entry, 'poker_meeting': meeting_announcement(),
                 'burrow': {'price': PRICE, 'max_length': MAX_LENGTH, **await page(db, uid)}},
        'history': await describe_transactions(db, history),
    })


async def city_suggestions(request):
    from community_bot.city_lookup import popular_cities, search_cities

    query = request.query.get('q', '').strip()
    try:
        if not query:
            cities, _ = popular_cities()
        elif len(query) <= 100:
            cities = await search_cities(query)
        else:
            raise ValueError('Слишком длинный запрос')
    except ValueError as error:
        return web.json_response({'error': str(error)}, status=400)
    return web.json_response({'items': cities}, headers={'Cache-Control': 'no-store'})


async def register_app(request):
    """Self-registration never creates, approves or changes a chat application."""
    from community_bot.city_lookup import city_label_matches, resolve_city_id
    from community_bot.database import utcnow
    from community_bot.profile_fields import app_profile_ready, profile_age, profile_revision, validate_birth_date

    db = request.app['db']
    user = await actor(request)
    body = await request.json()
    if not isinstance(body, dict) or set(body) - {'name', 'age', 'birth_date', 'city', 'city_id'}:
        raise ValueError('Проверь поля регистрации')
    if app_profile_ready(user) and not ({'city', 'city_id'} & body.keys()):
        return web.json_response({'ok': True, 'revision': profile_revision(user)})
    name = user.get('profile_name') or body.get('name')
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 50:
        return web.json_response({'error': 'Укажи имя (до 50 символов)'}, status=400)
    try:
        birth_date = user.get('birth_date')
        age = profile_age(user)
        if age is None and body.get('birth_date'):
            birth_date = validate_birth_date(body['birth_date'])
            age = profile_age({'birth_date': birth_date})
        if age is None:
            age = body.get('age')
            if type(age) is not int or not 14 <= age <= 120:
                raise ValueError('Укажи возраст от 14 до 120 лет')
            birth_date = None
        city = user.get('city')
        if isinstance(body.get('city_id'), str):
            city = await resolve_city_id(body['city_id'])
            if not city_label_matches(body.get('city', ''), city):
                raise ValueError('Выбери город заново')
        elif user.get('city') and body.get('city') == user['city']:
            city = user['city']
        elif 'city' in body or 'city_id' in body:
            raise ValueError('Выбери город из списка')
    except ValueError as error:
        return web.json_response({'error': str(error)}, status=400)
    # Preserve existing identity, balance, roles, moderation and application state.
    await db.execute(
        '''UPDATE users SET profile_name=COALESCE(NULLIF(TRIM(profile_name), ''), ?),
                  birth_date=COALESCE(NULLIF(birth_date, ''), ?),
                  age=CASE WHEN COALESCE(NULLIF(birth_date, ''), ?) IS NULL THEN ? ELSE NULL END,
                  city=COALESCE(?, city), updated_at=? WHERE user_id=?''',
        (name.strip(), birth_date, birth_date, age, city, utcnow(), user['user_id']),
    )
    updated = await db.get_user(user['user_id'])
    return web.json_response({'ok': True, 'revision': profile_revision(updated)})


async def set_city(request):
    from community_bot.city_lookup import resolve_city_id, resolve_city_text

    payload = await request.json()
    if not isinstance(payload, dict) or set(payload) not in ({'city_id'}, {'city'}):
        return web.json_response({'error': 'Выбери город из списка'}, status=400)
    try:
        city = (await resolve_city_id(payload['city_id']) if 'city_id' in payload
                else await resolve_city_text(payload['city']))
    except ValueError as error:
        return web.json_response({'error': str(error)}, status=400)
    user = await actor(request)
    await request.app['db'].update_profile(user['user_id'], 'city', city)
    return web.json_response({'ok': True, 'city': city})


async def prepare(request):
    from community_bot.shop_api import quote

    data = await request.json()
    if not isinstance(data, dict):
        raise ValueError('Ожидается объект')
    return web.json_response(await quote(request.app['db'], request.app['settings'], await actor(request), data))


async def confirm(request):
    from community_bot.shop_api import purchase

    data = await request.json()
    if not isinstance(data, dict) or not isinstance(data.get('token'), str):
        raise ValueError('Открой подтверждение покупки заново')
    if 'video_file_id' in data:
        return web.json_response({'ok': False, 'message': 'Открой подтверждение покупки заново'}, status=409)
    db = request.app['db']
    from community_bot.rsvp import event_lock

    gain = {}
    async with event_lock(db, 'shop:'+data['token']):
        ok, message = await purchase(
            db, request.app['settings'], request.app['bot'], await actor(request), data['token'], care_gain=gain,
        )
    payload = {'ok': ok, 'message': message}
    if ok and gain:
        payload['care_gain'] = gain
    return web.json_response(payload, status=200 if ok else 409)


async def join_event(request):
    from community_bot.rsvp import event_lock, refresh_event_markup, send_attendance_confirmation

    user = await actor(request)
    db, bot = request.app['db'], request.app['bot']
    data = await request.json()
    if not isinstance(data, dict):
        raise ValueError("Ожидается объект")
    event = await db.get_studio_event(str(data.get('event_id', '')))
    if not event or event['status'] != 'active':
        return web.json_response({'error': 'Мероприятие изменилось. Обновите экран'}, status=409)
    eid = event['event_id']
    async with event_lock(db, eid):
        offer = await db.get_event_offer(eid)
        price = int(offer['price']) if offer else 0
        if type(data.get('price')) is not int or data['price'] != price:
            return web.json_response({'error': 'Цена изменилась. Обновите экран'}, status=409)
        if price:
            ok, message, _ = await db.pay_event_offer(eid, user['user_id'], price)
        else:
            ok, message = await db.add_rsvp(eid, user['user_id'], 0, kind='rsvp')
        if ok and event['rsvp_enabled']:
            await refresh_event_markup(bot, db, eid)
    if ok:
        message = 'Вы в списке участников!'
        if not price:
            sent = await send_attendance_confirmation(bot, db, user['user_id'], event)
            if sent is False:
                message += ' Подробности здесь, в карточке события.'
    return web.json_response({'ok': ok, 'message': message}, status=200 if ok else 409)


def normalized_photo(raw: bytes) -> bytes:
    return _normalized_photo(BytesIO(raw), profile_upload=False)


def normalized_profile_photo(source) -> bytes:
    return _normalized_photo(source, profile_upload=True)


def _normalized_photo(source, *, profile_upload: bool) -> bytes:
    from PIL import Image, ImageOps, UnidentifiedImageError

    formats = ['JPEG', 'PNG', 'WEBP']
    if profile_upload:
        from pillow_heif import is_supported, register_heif_opener

        formats += ['AVIF', 'GIF', 'BMP', 'TIFF']
        if is_supported(source.read(16)):
            register_heif_opener()
            formats.append('HEIF')
    try:
        with Image.open(source, formats=formats if profile_upload else None) as image:
            pixels = image.width * image.height
            if not profile_upload and (image.format not in formats or pixels > 20_000_000):
                raise ValueError('Нужна фотография JPG, PNG или WebP до 20 мегапикселей')
            if profile_upload and pixels > (160_000_000 if image.format == 'JPEG' else 64_000_000):
                raise ValueError('У фото слишком высокое разрешение. Попробуй уменьшить его')
            image.draft('RGB', (1600, 1600))
            image.thumbnail((1600, 1600))
            result = ImageOps.exif_transpose(image)
            if profile_upload and ('A' in result.getbands() or 'transparency' in result.info):
                rgba = result.convert('RGBA')
                result = Image.new('RGB', rgba.size, 'white')
                result.paste(rgba, mask=rgba.getchannel('A'))
            width, height = result.size
            if profile_upload and max(width, height) > 20 * min(width, height):
                minimum = (max(width, height) + 19) // 20
                result = ImageOps.pad(result, (max(width, minimum), max(height, minimum)), color='white')
            output = BytesIO()
            result.convert('RGB').save(output, 'JPEG', quality=88)
            return output.getvalue()
    except UnidentifiedImageError as error:
        if profile_upload:
            raise ValueError('Выбери фото JPG, PNG, WebP, HEIC, AVIF, GIF, BMP или TIFF') from error
        raise ValueError('Не удалось прочитать фотографию') from error
    except Image.DecompressionBombError as error:
        raise ValueError('У фото слишком высокое разрешение. Попробуй уменьшить его') from error
    except (OSError, SyntaxError, EOFError) as error:
        raise ValueError('Не удалось прочитать фотографию') from error


async def profile_privacy(request):
    from community_bot.profile_visibility import FIELDS, public_fields, set_fields

    user = await actor(request)
    db, uid = request.app['db'], user['user_id']
    if request.method == 'GET':
        visible = await public_fields(db, user)
        return web.json_response({
            'owned': await db.owns_profile_privacy(uid),
            'hidden': bool(user['profile_private']),
            'fields': {field: field in visible for field in FIELDS},
        })
    payload = await request.json()
    if not isinstance(payload, dict):
        raise ValueError('Укажи настройку приватности')
    if set(payload) == {'hidden'} and type(payload['hidden']) is bool:
        changed = await db.set_profile_privacy(uid, payload['hidden'])
    elif set(payload) == {'fields'} and isinstance(payload['fields'], dict):
        changed = await set_fields(db, uid, payload['fields'])
    else:
        raise ValueError('Укажи настройку приватности')
    if not changed:
        return web.json_response({'error': 'Сначала купи закрытый профиль в магазине'}, status=403)
    return web.json_response({'ok': True, 'message': 'Настройки профиля сохранены'})


async def save_profile_theme(request):
    from community_bot.profile_theme import DEFAULT_THEME, THEMES, set_theme

    payload = await request.json()
    theme = payload.get('theme') if isinstance(payload, dict) and set(payload) == {'theme'} else None
    if theme == 'default':
        theme = DEFAULT_THEME  # Previously opened Mini Apps can still send this choice.
    if theme == 'toilet':  # Older open clients use the old theme name.
        theme = 'nft'
    if not isinstance(theme, str) or theme not in THEMES:
        return web.json_response({'error': 'Выбери цвет из палитры'}, status=400)
    await set_theme(request.app['db'], request['actor']['id'], theme)
    return web.json_response({'theme': theme})


async def save_profile(request):
    from community_bot.profile_fields import validate_profile_fields

    user = await actor(request)
    data = await request.json()
    if (not isinstance(data, dict) or not {'fields', 'revision'} <= set(data)
            or set(data) - {'fields', 'revision', 'city_id'}
            or not isinstance(data['revision'], str)):
        raise ValueError('Некорректный запрос профиля')
    fields = validate_profile_fields(data['fields'])
    if 'city_id' in data and ('city' not in fields or not isinstance(data['city_id'], str)):
        raise ValueError('Выбери город из списка')
    if 'city' in fields and (fields['city'] != user.get('city') or 'city_id' in data):
        from community_bot.city_lookup import city_label_matches, resolve_city_id, resolve_city_text

        selected_city = (await resolve_city_id(data['city_id']) if 'city_id' in data
                         else await resolve_city_text(fields['city']))
        if 'city_id' in data and not city_label_matches(fields['city'], selected_city):
            raise ValueError('Выбранный город не совпадает с введённым. Выбери город заново.')
        fields['city'] = selected_city
    if not await request.app['db'].save_self_profile(user['user_id'], fields, data['revision']):
        return web.json_response({'error': 'Профиль уже изменился в боте. Обнови ЛК перед сохранением'}, status=409)
    return web.json_response({'ok': True, 'message': 'Профиль сохранён — изменения уже видны в боте'})


async def read_profile_photo(request):
    if request.content_length is not None and request.content_length > AVATAR_MAX_BYTES:
        raise web.HTTPRequestEntityTooLarge(AVATAR_MAX_BYTES, request.content_length)
    from community_bot.media_cache import images

    async with request.app['avatar_uploads']:
        with TemporaryFile('w+b') as source:
            size = 0
            async for chunk in request.content.iter_chunked(256 * 1024):
                size += len(chunk)
                if size > AVATAR_MAX_BYTES:
                    raise web.HTTPRequestEntityTooLarge(AVATAR_MAX_BYTES, size)
                source.write(chunk)
            source.seek(0)
            return await images(request).normalize(source, profile=True)


async def upload_avatar(request):
    from community_bot.profile_fields import profile_revision

    user = await actor(request)
    # Check the version before reading the body, then again in the save transaction.
    revision = request.headers.get('X-Profile-Revision', '')
    if revision != profile_revision(user):
        return web.json_response({'error': 'Профиль изменился. Обнови ЛК и повтори загрузку'}, status=409)
    try:
        photo = await read_profile_photo(request)
    except ValueError as error:
        return web.json_response({'error': str(error)}, status=400)
    if not await request.app['db'].save_self_profile(user['user_id'], {}, revision, photo=photo):
        return web.json_response({'error': 'Профиль изменился во время загрузки. Обнови ЛК и повтори'}, status=409)
    return web.json_response({'ok': True, 'message': 'Фото профиля обновлено в миниапке и боте'})


async def upload_profile_video(request):
    from aiogram.exceptions import TelegramAPIError
    from aiogram.types import BufferedInputFile

    from community_bot.profile_fields import profile_revision
    from community_bot.rsvp import event_lock
    from community_bot.shop_api import read_avatar_video

    user, db = await actor(request), request.app['db']
    uid = user['user_id']
    if not await db.feature_enabled('profile_video') or not await db.owns_video_avatar(uid):
        return web.json_response({'error': 'Видео-аватар недоступен. Проверь покупку в магазине.'}, status=403)
    revision = request.headers.get('X-Profile-Revision', '')
    stale = {'error': 'Профиль изменился. Обнови ЛК и повтори загрузку'}
    if revision != profile_revision(user):
        return web.json_response(stale, status=409)
    async with event_lock(db, f'profile-video:{uid}'), request.app['avatar_uploads']:
        if revision != profile_revision(await db.get_user(uid) or {}):
            return web.json_response(stale, status=409)
        try:
            raw = await read_avatar_video(request)
        except ValueError as error:
            return web.json_response({'error': str(error)}, status=400)
        try:
            sent = await request.app['bot'].send_video(
                uid, BufferedInputFile(raw, filename='nora-profile.mp4'),
                caption='Видео для профиля Норы.', disable_notification=True,
            )
        except TelegramAPIError:
            return web.json_response({'error': 'Telegram не принял видео. Открой диалог с ботом и повтори'}, status=502)
        if not await db.replace_profile_avatar_file(uid, sent.video.file_id, video=True, revision=revision):
            return web.json_response(stale, status=409)
    return web.json_response({'ok': True, 'message': 'Видео профиля обновлено. Печеньки не списаны.'})


async def avatar(request):
    from community_bot.media_cache import AVATAR_TYPES, avatar_video_key, images

    user = await actor(request)
    file_id, media_type = user.get('avatar_file_id'), user.get('avatar_media_type')
    if not file_id or media_type not in AVATAR_TYPES:
        raise web.HTTPNotFound()
    media = images(request)
    try:
        if media_type == 'video':
            etag = '"' + avatar_video_key(file_id, False) + '"'
            headers = {'ETag': etag}
            if request.headers.get('If-None-Match') == etag:
                return web.Response(status=304, headers=headers)
            clip = await media.avatar_video(file_id)
            return web.Response(body=clip, content_type='video/mp4', headers=headers)
        photo = await media.avatar(file_id)
    except (TelegramAPIError, ClientError, OSError, ValueError):
        raise web.HTTPNotFound() from None
    return web.Response(body=photo, content_type='image/jpeg')


async def index(request):
    return web.FileResponse(ROOT / 'index.html')


def create_app(db: Database, settings, bot, admin_runtime=None):
    from community_bot import staff_chat

    app = web.Application(middlewares=[protection, staff_chat.protect_chat], client_max_size=31 * 1024 * 1024)
    app.update(db=db, settings=settings, bot=bot, avatar_uploads=asyncio.Semaphore(2))
    from community_bot.media_cache import MediaImages
    from community_bot.track_disk_cache import TrackDiskCache

    app['track_disk_cache'] = TrackDiskCache()
    app['media_images'] = MediaImages(bot, db)
    async def close_media(_):
        app['track_disk_cache'].close()
        await app['media_images'].close()
    app.on_cleanup.append(close_media)
    from community_bot.inline_icons import serve_icon

    app.router.add_get('/inline-icons/v1/{name}.png', serve_icon)
    app.router.add_get('/', index)
    app.router.add_get('/game/nora-theme.mp3', lambda _: web.FileResponse(
        ASSETS / 'game' / 'nora-theme.mp3', headers={'Content-Type': 'audio/mpeg'}))
    for name in ('nora-memory-intro.mp3', 'nora-memory-loop.mp3'):
        app.router.add_get('/game/' + name, lambda _, track=name: web.FileResponse(
            ASSETS / 'game' / track, headers={'Content-Type': 'audio/mpeg'}))
    app.router.add_get('/healthz', lambda _: web.json_response({'ok': True}))
    from community_bot import dedzytwo_story, poker_dec26, story_reward
    app.router.add_get('/story/dedzytwo.mp4', dedzytwo_story.video)
    app.router.add_get('/story/dedzytwo-poster.jpg', dedzytwo_story.poster)
    app.router.add_get('/api/story/dedzytwo/status', dedzytwo_story.status)
    app.router.add_post('/api/story/dedzytwo/like', dedzytwo_story.like)
    for art in ('cookie-reward-cover.png', 'cookie-reward-share.png'):
        app.router.add_get('/story/' + art, lambda _, name=art: web.FileResponse(ASSETS / 'stories' / name))
    app.router.add_get('/story/poker-dec26.jpg', lambda _: web.FileResponse(poker_dec26.COVER))
    app.router.add_get('/api/poker/tournament', poker_dec26.miniapp_tournament)
    app.router.add_post('/api/poker/tournament', poker_dec26.miniapp_tournament)
    app.router.add_get('/api/story/cookie-reward', story_reward.status)
    app.router.add_post('/api/story/cookie-reward', story_reward.submit)
    if bot is not None and getattr(settings, 'community_chat_id', 0):
        async def start_story_notifications(application):
            application['dedzy_story_notices_task'] = asyncio.create_task(
                dedzytwo_story.notification_worker(application),
            )

        async def close_story_notifications(application):
            task = application.get('dedzy_story_notices_task')
            if task is not None:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass

        app.on_startup.append(start_story_notifications)
        app.on_cleanup.append(close_story_notifications)
    from community_bot import admin_web

    if bot is not None:
        app['admin_bridge'] = admin_web.AdminBridge(db, settings, bot, admin_runtime)
        async def close_admin(_):
            await app['admin_bridge'].dispatcher.storage.close()
        app.on_cleanup.append(close_admin)
    app.router.add_get('/api/admin', admin_web.panel)
    app.router.add_get(r'/api/admin/wallet/{user_id:[1-9][0-9]{0,17}}', admin_web.wallet_view)
    app.router.add_post('/api/admin/audit/view', admin_web.audit_view)
    app.router.add_post('/api/admin/reset', admin_web.reset)
    app.router.add_post('/api/admin/action', admin_web.action)
    app.router.add_post('/api/admin/input', admin_web.input_text)
    app.router.add_post('/api/admin/upload', admin_web.upload)
    app.router.add_get('/api/admin/media/{media_id}', admin_web.media)
    app.router.add_get('/api/me', overview)
    from community_bot import launch_gift, winter_gift

    app.router.add_get('/api/gifts/launch', launch_gift.status)
    app.router.add_post('/api/gifts/launch', launch_gift.claim)
    app.router.add_post('/api/winter/interact', winter_gift.interact)
    app.router.add_get('/api/app-tour', app_tour)
    app.router.add_post('/api/app-tour', app_tour)
    app.router.add_post('/api/owner-welcome-preview', owner_welcome_preview)
    from community_bot import uno_api
    from community_bot.beta_games import dice_access

    app.router.add_get('/api/dice/access', dice_access)
    uno_api.register(app)
    app.router.add_get('/api/cities', city_suggestions)
    app.router.add_post('/api/city', set_city)
    app.router.add_post('/api/register', register_app)
    app.router.add_post('/api/application', submit_application)
    app.router.add_post('/api/profile', save_profile)
    app.router.add_get('/api/profile/privacy', profile_privacy)
    app.router.add_post('/api/profile/privacy', profile_privacy)
    app.router.add_post('/api/profile/theme', save_profile_theme)
    app.router.add_post('/api/profile/avatar', upload_avatar)
    app.router.add_post('/api/profile/avatar/video', upload_profile_video)
    app.router.add_get('/api/profile/avatar', avatar)
    from community_bot import cabinet_api, events_api, friends_api, mafia_api, rocket_api, sea_api, seasonal, shop_api

    app.router.add_get('/api/seasonal', seasonal.status)
    app.router.add_get('/api/seasonal/items', seasonal.items_endpoint)
    app.router.add_post('/api/seasonal/save', seasonal.save_endpoint)
    app.router.add_post('/api/seasonal/remove', seasonal.remove_endpoint)
    app.router.add_post('/api/seasonal/upload', seasonal.upload_image)
    app.router.add_get('/seasonal/media/{token}', seasonal.image)
    app.router.add_post('/api/seasonal/buy/prepare', seasonal.buy_prepare_endpoint)
    app.router.add_post('/api/seasonal/buy/confirm', seasonal.buy_confirm_endpoint)
    app.router.add_post('/api/seasonal/join', seasonal.participate)
    app.router.add_get('/api/seasonal/manage', seasonal.manage)
    app.router.add_post('/api/seasonal/draw/prepare', seasonal.draw_prepare)
    app.router.add_post('/api/seasonal/draw/confirm', seasonal.draw_confirm)
    app.router.add_get('/seasonal/pink-guardian-season1.jpg', lambda _: web.FileResponse(
        ASSETS / 'seasonal' / 'pink-guardian-season1.jpg'))
    from community_bot import burrow_feed, community_api, social_profiles

    app.router.add_get('/api/burrow', burrow_feed.list_posts)
    app.router.add_post('/api/burrow', burrow_feed.publish)
    app.router.add_post('/api/burrow/{id}/reaction', burrow_feed.react)
    app.router.add_get('/api/community', community_api.status)
    from community_bot import incognito_api, staff_chat_live

    app.router.add_post('/api/incognito/{action}', incognito_api.endpoint)
    for name in ('incognito.js', 'incognito.css'):
        app.router.add_get('/' + name, lambda _, n=name: web.FileResponse(ROOT / n))
    app.cleanup_ctx.append(incognito_api.cleanup_context)

    chat_hub = staff_chat_live.StaffChatHub()
    app['staff_chat_hub'] = chat_hub
    app['staff_chat_handshake_gate'] = asyncio.Semaphore(24)
    db._staff_chat_hub = chat_hub

    async def close_staff_chat(_):
        await chat_hub.shutdown()
        if getattr(db, '_staff_chat_hub', None) is chat_hub:
            delattr(db, '_staff_chat_hub')

    app.on_cleanup.append(close_staff_chat)
    app.router.add_get('/ws/community/chat', staff_chat_live.connect)
    app['staff_chat_media_gate'] = asyncio.Semaphore(2)
    app['staff_chat_join_link'] = staff_chat.ChatJoinLink()
    app.router.add_post('/api/community/chat/open', staff_chat.open_chat)
    app.router.add_get('/api/community/chat', staff_chat.feed)
    app.router.add_post('/api/community/chat/hide', staff_chat.hide)
    from community_bot import staff_chat_admin
    app.router.add_get('/api/community/chat/admin', staff_chat_admin.capabilities)
    app.router.add_post('/api/community/chat/admin', staff_chat_admin.change)
    from community_bot import staff_chat_moderation
    app.router.add_get('/api/community/chat/moderation', staff_chat_moderation.capabilities)
    app.router.add_post('/api/community/chat/moderation', staff_chat_moderation.action)
    app.router.add_get('/api/community/chat/moderation/logs', staff_chat_moderation.audit)
    from community_bot import staff_chat_reactions
    app.router.add_post('/api/community/chat/reaction', staff_chat_reactions.set_reaction)
    from community_bot import staff_chat_send
    app['staff_chat_send_locks'] = {}
    app['staff_chat_last_sent'] = {}
    app['staff_chat_voice_gate'] = asyncio.Semaphore(2)
    app.router.add_post('/api/community/chat/send', staff_chat_send.send_text)
    app.router.add_post('/api/community/chat/upload', staff_chat_send.send_attachment)
    from community_bot import staff_chat_delivery
    app.router.add_get(r'/api/community/chat/delivery/{operation_id}', staff_chat_delivery.status)
    app.router.add_get(r'/api/community/chat/media/{message_id:\d+}', staff_chat.media)
    app.router.add_get('/api/community/people', community_api.directory)
    app.router.add_get('/api/community/lobbies', community_api.lobbies)
    app.router.add_get('/api/community/presence', community_api.presence)
    app.router.add_get('/api/presence', social_profiles.status)
    app.router.add_post('/api/presence', social_profiles.update)
    app.router.add_get('/api/people', social_profiles.profile)
    app.router.add_get('/api/people/{user_id}', social_profiles.profile)
    app.router.add_get('/api/people/{user_id}/gifts', social_profiles.profile_gifts)
    app.router.add_post('/api/people/{user_id}/gifts', social_profiles.send_profile_gift)
    app.router.add_post('/api/people/gifts/{gift_id}/visibility', social_profiles.hide_profile_gift)
    app.router.add_post('/api/people/gifts/pins', social_profiles.pin_profile_gift)
    app.router.add_get('/api/people/{user_id}/avatar', social_profiles.avatar)
    app.router.add_get('/api/people/{user_id}/track', social_profiles.track_audio)
    app.router.add_get('/api/profile/track', social_profiles.track_audio)
    app.router.add_post('/api/people/{user_id}/track/save', social_profiles.save_profile_track)
    app.router.add_post('/api/profile/track/save', social_profiles.save_profile_track)
    app.router.add_get('/api/music-library', social_profiles.music_library)
    app.router.add_post('/api/music-library', social_profiles.music_library)
    app.router.add_post('/api/music-library/visibility', social_profiles.library_visibility)
    app.router.add_get('/api/music-library/current', social_profiles.current_track_collection)
    app.router.add_post('/api/music-library/current', social_profiles.current_track_collection)
    from community_bot import music_artist, music_covers, music_discovery

    app.router.add_get(r'/music-art/{payload:[A-Za-z0-9_-]+}/{signature:[a-f0-9]{64}}', music_covers.serve)

    app.router.add_get('/api/music-library/artist', music_artist.artist_page)
    app.router.add_post('/api/music-library/artist', music_artist.save_all)
    app.router.add_get('/api/music-library/artist/{track_id}', music_artist.audio)
    app.router.add_get('/api/music-library/search', music_discovery.search)
    app.router.add_get('/api/music-library/wave', music_discovery.wave)
    app.router.add_post('/api/music-library/import', music_discovery.import_track)
    app.router.add_post('/api/music-library/play', music_discovery.play_track)
    app.router.add_get('/api/music-library/history', music_discovery.history)
    app.router.add_get('/api/music-library/social', music_discovery.social)
    app.router.add_post('/api/music-library/activity', music_discovery.activity_visibility)
    app.router.add_post('/api/music-library/listened', music_discovery.listened)
    app.router.add_post('/api/music-library/playing', music_discovery.playing)
    app.router.add_get('/api/music-library/buffer', music_discovery.buffer_start, allow_head=False)
    app.router.add_get('/api/music-library/preload', music_discovery.preload, allow_head=False)
    app.router.add_get('/api/music-library/history/{track_id}', music_discovery.audio)
    app.router.add_get('/api/music-library/social/{track_id}', music_discovery.audio)
    app.router.add_get('/api/music-library/{track_id}', social_profiles.library_audio)
    app.router.add_get('/api/people/{user_id}/music-library', social_profiles.public_music_library)
    app.router.add_get('/api/people/{user_id}/music-library/{track_id}', social_profiles.library_audio)
    app.router.add_get('/api/friends', friends_api.status)
    app.router.add_post('/api/friends/action', friends_api.action)
    from community_bot import lobby_widget, music_api, nora_burrows, nora_cinema, nora_game_api, nora_game_chat

    app.router.add_get('/api/community/music', music_api.delivery_status)
    app.router.add_post('/api/community/music', music_api.send_track)
    app.router.add_post('/api/community/music/share', social_profiles.share_track)
    app.router.add_get('/api/nora-game/records', music_api.collection)
    app.router.add_post('/api/nora-game/records', music_api.record_action)
    for name in ('dedzytwo-s1.mp3', 'dedzytwo-02.mp3', 'dedzytwo-03.mp3', 'dedzytwo-04.mp3',
                 'dedzytwo-06.mp3', 'dedzytwo-cover.png', 'dedzytwo-playlist.jpg'):
        app.router.add_get('/game/' + name, lambda r, n=name: web.FileResponse(ASSETS / 'game' / n))
    app['nora_lobby'] = {}
    app['nora_visits'] = nora_burrows.Visits()
    app.router.add_get('/api/nora-game/burrow', nora_burrows.api)
    app.router.add_post('/api/nora-game/burrow', nora_burrows.api)
    app['nora_cinema'] = nora_cinema.Cinema(app['media_images'])
    app.router.add_get('/api/nora-game/cinema', nora_cinema.cinema_api)
    app.router.add_post('/api/nora-game/cinema', nora_cinema.cinema_api)
    app['nora_game_chat'] = nora_game_chat.GameChat(bot, getattr(settings, 'community_chat_id', 0))
    app.router.add_get('/api/nora-game/chat', nora_game_chat.feed)
    app.router.add_post('/api/nora-game/chat', nora_game_chat.send)
    app.router.add_post('/api/nora-game/chat/profile', nora_game_chat.profile_card)
    app['nora_observatory'] = {}
    app.cleanup_ctx.append(lobby_widget.lifecycle)
    app.cleanup_ctx.append(nora_game_api.lobby_record_lifecycle)
    app.router.add_post('/api/nora-game/lobby', nora_game_api.lobby)
    app.router.add_get('/nora-game/socket', nora_game_api.lobby_socket)
    app.router.add_get('/api/nora-game', nora_game_api.status)
    app.router.add_get('/api/nora-game/pet', nora_game_api.companion)
    app.router.add_post('/api/nora-game/pet/stroke', nora_game_api.stroke_companion)
    app.router.add_post('/api/nora-game', nora_game_api.register)
    app.router.add_post('/api/nora-game/wings', nora_game_api.change_wings)
    app.router.add_post('/api/nora-game/outfit', nora_game_api.save_outfit)
    app.router.add_get('/api/mafia', mafia_api.status)
    app.router.add_post('/api/mafia/action', mafia_api.action)
    from community_bot import barricade_api, chess_api, chess_invites, dot_api, durak_api, poker_api, poker_tournament

    durak_api.register(app)
    barricade_api.register(app)
    chess_api.register(app)
    chess_invites.register(app)
    dot_api.register(app)
    poker_api.register(app)
    poker_tournament.install(app)
    app.router.add_get('/api/rocket', rocket_api.status)
    app.router.add_post('/api/rocket/prepare', rocket_api.prepare)
    app.router.add_post('/api/rocket/launch', rocket_api.launch)
    app.router.add_post('/api/rocket/cashout', rocket_api.cashout)
    app.router.add_get('/api/sea', sea_api.status)
    app.router.add_post('/api/sea/action', sea_api.action)

    from community_bot.game_exit import leave as leave_game
    from community_bot.game_invitations import open_invitation, quick_preview

    app.router.add_post('/api/games/invite', open_invitation)
    app.router.add_post(r'/api/games/exit/{game:durak|barricade|sea|mafia|rocket}', leave_game)
    app.router.add_get(r'/api/games/quick/{game:durak|barricade}/{rid:[a-f0-9]{16}}', quick_preview)

    from community_bot.interactive_runtime import lifecycle

    app.cleanup_ctx.append(lifecycle)

    app.router.add_post('/api/pet/prepare', cabinet_api.pet_prepare)
    app.router.add_post('/api/pet/action', cabinet_api.pet_action)
    app.router.add_post('/api/pet/room', cabinet_api.pet_room)
    from community_bot import pet_gallery

    app.router.add_get('/api/pet/gallery', pet_gallery.gallery)
    for name in ('pet-customization.js', 'pet-customization.css'):
        app.router.add_get('/' + name, lambda _, n=name: web.FileResponse(ROOT / n))
    app.router.add_post('/api/wallet/prepare', cabinet_api.wallet_prepare)
    app.router.add_post('/api/wallet/confirm', cabinet_api.wallet_confirm)
    app.router.add_get('/api/wallet/history', cabinet_api.wallet_history)
    app.router.add_get('/api/notices/live', cabinet_api.live_notices)
    app.router.add_get('/api/notices', cabinet_api.notices)
    app.router.add_get('/api/notices/widget/{notice_id}', cabinet_api.widget_notice)
    app.router.add_post('/api/notices', cabinet_api.notices_update)

    app.router.add_post('/api/shop/video', shop_api.upload_video)
    app.router.add_get('/api/shop/media/{sku}', shop_api.product_image)
    app.router.add_get('/shop/ozon-sbp.jpg', lambda _: web.FileResponse(COOKIE_PAYMENT_QR))
    app.router.add_post('/api/shop/topup/prepare', shop_api.topup_prepare)
    app.router.add_post('/api/shop/topup/receipt', shop_api.topup_receipt)
    app.router.add_post('/api/shop/prepare', prepare)
    app.router.add_post('/api/shop/confirm', confirm)
    app.router.add_post('/api/events/join', join_event)
    app.router.add_get('/api/events/manage', events_api.editor)
    app.router.add_post('/api/events/save', events_api.save)
    app.router.add_post('/api/events/publish', events_api.publish)
    app.router.add_post('/api/events/delete', events_api.delete)
    app.router.add_post('/api/events/upload', events_api.upload)
    app.router.add_get('/api/events/{event_id}/cover', events_api.cover)
    app.router.add_get('/api/events/{event_id}/participants', events_api.participants)
    for name in (
        'i18n-en.js', 'i18n.js', 'intro.js', 'city-picker.js', 'app.js', 'home-screen.js', 'home-stories.js',
        'home.js', 'shop.js',
        'cabinet.js', 'pet.js', 'pet-companion.css', 'pet-sticker.js', 'pet-sticker.css', 'pet-roam.js',
        'pet-sendoff.js', 'admin.js',
                 'interactive.js', 'nora-voxel.js', 'nora-wings.js', 'nora-scenery.js', 'nora-companion.js',
                 'nora-burrow.js', 'nora-burrow-models.js', 'nora-burrow-items.json',
                 'nora-burrow-trail.js', 'nora-burrow-trail.json',
                 'nora-world.js', 'nora-records.js', 'nora-game.js', 'people.js', 'profile-track.js',
                 'nora-diorama.js', 'nora-diorama-scene.js', 'nora-shrine.js', 'nora-score.js', 'nora-diorama.css',
                 'nora-observatory.js', 'nora-observatory.json', 'nora-chat.js', 'nora-cinema.js', 'nora-cinema.json',
                 'community.js', 'staff-chat-delivery.js', 'staff-chat.js', 'avatars.js', 'commands.js',
                 'events.js', 'sea.js', 'durak.js', 'durak.css', 'dot-core.js', 'dot.js',
                 'dice-core.js', 'dice-render.js', 'dice.js', 'dice.css', 'card-game-audio.js',
                 'uno.js', 'uno-scene.js', 'uno.css',
                 'music-artist.css', 'music-wave.js', 'music-wave.css',
                 'barricade.js', 'barricade-board.js', 'barricade-audio.js', 'barricade.css',
                 'desktop.js', 'desktop.css', 'nav-glass.js', 'style.css', 'winter.js', 'winter.css',
                 'story-reward.css', 'wallet-bank.css',
                 'winter-scene.js', 'winter-courtyard.webp', 'winter-theme.mp3'):
        app.router.add_get('/'+name, lambda r, n=name: web.FileResponse(ROOT / n))
    app.router.add_get('/gift-art/{sku}.json', gift_animation)
    app.router.add_get(
        '/gift-art/toilet-pattern.svg',
        lambda _: web.FileResponse(
            ROOT / 'gift-art' / 'toilet-pattern.svg', headers={'Content-Type': 'image/svg+xml'},
        ),
    )
    from community_bot.telegram_profile_gifts import gift_media
    app.router.add_get('/telegram-gift-art/{key}', gift_media)
    for name in ('three.module.js', 'three.core.js', 'lottie-light.min.js', 'dice-pixi.bundle.js'):
        app.router.add_get('/vendor/' + name, lambda r, n=name: web.FileResponse(
            ROOT / 'vendor' / n, headers={'Content-Type': 'text/javascript'}))
    app.router.add_get('/fonts/Rubik-Variable.ttf', lambda _: web.FileResponse(
        ASSETS / 'fonts' / 'Rubik-Variable.ttf', headers={'Content-Type': 'font/ttf'}))
    app.router.add_get('/fonts/Rubik-OFL.txt', lambda _: web.FileResponse(
        ASSETS / 'fonts' / 'Rubik-OFL.txt', headers={'Content-Type': 'text/plain; charset=utf-8'}))
    app.router.add_get('/fonts/Monocraft.ttf', lambda _: web.FileResponse(
        ASSETS / 'fonts' / 'Monocraft.ttf', headers={'Content-Type': 'font/ttf'}))
    app.router.add_get('/fonts/Monocraft-LICENSE.txt', lambda _: web.FileResponse(
        ASSETS / 'fonts' / 'Monocraft-LICENSE.txt', headers={'Content-Type': 'text/plain; charset=utf-8'}))
    app.router.add_get('/game/wings-license.txt', lambda _: web.FileResponse(ROOT / 'nora-wings-license.txt'))
    app.router.add_static('/game/sounds/', ASSETS / 'game' / 'sounds', show_index=False)
    app.router.add_static('/intro/', ASSETS / 'branding', show_index=False)
    app.router.add_static('/pet-art/', ASSETS / 'pets' / 'mini', show_index=False)
    app.router.add_static('/home-art/', ASSETS / 'home', show_index=False)
    app.router.add_static('/chess-v1/', ROOT / 'chess-v1', show_index=False)
    app.router.add_static('/barricade-sfx/', ROOT / 'barricade-sfx', show_index=False)
    app.router.add_static('/durak-cards/', ROOT / 'durak-cards', show_index=False)
    app.router.add_static('/art/', ASSETS / 'stickers', show_index=False)
    if (ROOT / 'uno-renderer').is_dir():
        app.router.add_static('/uno-renderer/', ROOT / 'uno-renderer', show_index=False)
    return app


async def start_server(db, settings, bot, admin_runtime=None):
    runner = web.AppRunner(create_app(db, settings, bot, admin_runtime), access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, '0.0.0.0', int(os.getenv('PORT', '8080'))).start()
    except BaseException:
        await runner.cleanup()
        raise
    return runner
