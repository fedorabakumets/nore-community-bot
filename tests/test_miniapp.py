import asyncio
import hashlib
import hmac
import json
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock
from urllib.parse import urlencode

import pytest
from aiohttp import web

from community_bot.database import Database
from community_bot.miniapp import (
    confirm,
    overview,
    owner_welcome_preview,
    prepare,
    protection,
    register_app,
    submit_application,
    validate_init_data,
)


def signed(uid=7, date=1000, token='test-only'):
    data = {'auth_date': str(date), 'user': json.dumps({'id': uid, 'first_name': 'Анна'})}
    secret = hmac.new(b'WebAppData', token.encode(), hashlib.sha256).digest()
    data['hash'] = hmac.new(secret, '\n'.join(f'{k}={v}' for k, v in sorted(data.items())).encode(),
                            hashlib.sha256).hexdigest()
    return urlencode(data)


def test_telegram_signature_and_ttl():
    assert validate_init_data(signed(), 'test-only', now=1001)['id'] == 7
    for raw, token, now in [(signed(), 'wrong', 1001), (signed(), 'test-only', 5000),
                            (signed(date=1200), 'test-only', 1000), (signed()+'&user=forged', 'test-only', 1001),
                            ('user=forged', 'test-only', 1000)]:
        with pytest.raises((ValueError, KeyError)):
            validate_init_data(raw, token, now=now)


class Request(dict):
    def __init__(self, db, uid=7, body=None):
        super().__init__(actor={'id': uid, 'first_name': 'Анна'})
        self.app = {'db': db, 'settings': SimpleNamespace(restricted_reputation_threshold=50, timezone='Europe/Moscow',
                                                     is_owner=lambda uid: uid == 99, moderator_ids=frozenset(),
                                                     bot_token='test-only', community_chat_id=0), 'bot': None}
        self.body = body or {}

    async def json(self):
        return self.body


@pytest.fixture
async def db(tmp_path):
    db = Database(tmp_path / 'mini.db')
    await db.initialize()
    await db.upsert_shop_item('rep_shield', price=12, enabled=1)
    for uid in (7, 8):
        await db.ensure_user(uid, telegram_name='Тест')
        await db.update_profile(uid, 'city', 'Тестоград')
        await db.execute("UPDATE users SET profile_name='Тест', age=25 WHERE user_id=?", (uid,))
        await db.add_cookies(uid, 100, 'test')
    return db


async def test_read_winter_gift_remains_in_notice_list_with_unread_backlog(db):
    from community_bot.cabinet_api import notices, notices_update
    from community_bot.winter_gift import record_action

    for action in ('star', 'snow', 'gift'):
        await record_action(db, 7, 2026, action)
    gift = await db.fetchone("SELECT id FROM notify_inbox WHERE user_id=7 AND channel='winter_gift'")
    await notices_update(Request(db, body={'action': 'read_item', 'id': f"inbox:{gift['id']}"}))
    for _ in range(41):
        await db.execute(
            "INSERT INTO notify_inbox(user_id,channel,text,created_at) "
            "VALUES(7,'games','Старое приглашение','2026-11-30')"
        )

    items = json.loads((await notices(Request(db))).body)['items']
    assert len(items) == 40
    assert items[0]['id'] == gift['id'] and items[0]['read']
    assert items[0]['text'].startswith('С наступающим Новым годом!')
    assert (await db.get_user(7))['cookies'] == 150
    assert not json.loads((await notices(Request(db, uid=8))).body)['items']


async def test_shop_prepare_never_debits_and_confirmation_is_actor_bound_and_once(db):
    response = await prepare(Request(db, body={'sku': 'rep_shield', 'price': 1, 'user_id': 8}))
    intent = json.loads(response.body)
    assert intent['price'] > 1
    assert (await db.get_user(7))['cookies'] == 100
    assert (await confirm(Request(db, uid=8, body={'token': intent['token']}))).status == 409
    assert (await confirm(Request(db, body={'token': intent['token']}))).status == 200
    assert (await confirm(Request(db, body={'token': intent['token']}))).status == 409
    assert (await db.get_user(7))['cookies'] == 100-intent['price']
    assert (await db.get_user(8))['cookies'] == 100


async def test_overview_exposes_only_allowlisted_own_fields(db, monkeypatch):
    from community_bot import updates

    monkeypatch.setattr(updates, 'UPDATES', (updates.BotUpdate(
        number=900, slug='public-test', title='Статья участникам', summary='Публичное описание',
        details=('Возможности для участников',), staff_details=('INTERNAL_ONLY_SENTINEL',),
    ),))
    request = Request(db)
    request.app['settings'].community_invite_url = 'javascript:alert(1)'
    response = await overview(request)
    data = json.loads(response.body)
    assert data['user']['user_id'] == 7
    assert 'moderator_note' not in data['user']
    assert 'bot_token' not in response.text
    assert 'telegraph_token' not in response.text
    assert 'INTERNAL_ONLY_SENTINEL' not in response.text
    assert 'community_url' not in data['home']
    assert data['home']['onboarding']['status'] == 'form'
    assert data['home']['news'][0]['details'] == ['Возможности для участников']


async def test_miniapp_gate_accepts_users_without_chat_approval(db):
    req = Request(db)
    req.path = '/api/profile'
    req.headers = {'Authorization': 'tma '+signed(date=int(time.time()))}
    handler = AsyncMock(return_value=web.json_response({'ok': True}))
    await db.execute("UPDATE users SET profile_name='Анна', birth_date='2000-01-01', hobbies='Кино',"
                     "profile_bio='Описание', avatar_file_id='photo' WHERE user_id=7")
    assert (await protection(req, handler)).status == 200
    application_id = await db.create_application(7, {})
    req.path = '/api/dot/status'
    assert (await protection(req, handler)).status == 200
    await db.decide_application(application_id, 99, 'rejected', None)
    assert (await protection(req, handler)).status == 200
    req.path = '/api/profile'
    await db.set_role(7, 'admin')
    assert (await protection(req, handler)).status == 200
    await db.set_role(7, 'member')
    application_id = await db.create_application(7, {})
    await db.decide_application(application_id, 99, 'approved', None)
    assert (await protection(req, handler)).status == 200
    handler.reset_mock()
    req.headers = {'Authorization': 'tma '+signed(uid=23, date=int(time.time()))}
    assert (await protection(req, handler)).status == 403
    assert await db.get_user(23) is None
    handler.assert_not_awaited()
    req.headers = {}
    assert (await protection(req, handler)).status == 401
    assert (await db.get_user(7))['cookies'] == 100


async def test_web_application_for_returning_banned_user_requires_review(db):
    bot = SimpleNamespace(
        send_message=AsyncMock(),
        create_chat_invite_link=AsyncMock(return_value=SimpleNamespace(invite_link='https://t.me/+review')),
        me=AsyncMock(return_value=SimpleNamespace(username='nora_community_bot')),
    )
    answers = {
        'name': '  Ника ', 'birth_date': '2000-01-01', 'ban_version': None,
    }

    async def call(path, handler, body=None, *, signed_in=True):
        req = Request(db, uid=42, body=body)
        req.path = path
        req.headers = {'Authorization': 'tma ' + signed(uid=42, date=int(time.time()))} if signed_in else {}
        req.app.update(
            settings=SimpleNamespace(**(vars(req.app['settings']) | {'community_chat_id': -100123}),
                                     owner_id=99, reviewers={99}, community_invite_url='https://t.me/+legacy'),
            bot=bot,
        )
        response = await protection(req, handler)
        return response.status, json.loads(response.body)

    assert (await call('/api/application', submit_application, answers, signed_in=False))[0] == 401
    status, home = await call('/api/me', overview)
    assert status == 200 and home['preview'] is True
    assert home['registration_required']['suggested_name'] == 'Анна'
    assert home['home']['news'] and 'staff_details' not in home['home']['news'][0]
    assert 'community_url' not in home['home']
    assert not await db.has_pending_application(42)
    assert await db.get_user(42) is not None
    assert home['registration_required']['onboarding']['status'] == 'form'
    assert await call('/api/application', submit_application, answers) == (200, {'status': 'pending'})
    assert await db.has_pending_application(42)
    assert (await db.get_user(42))['profile_name'] is None
    bot.send_message.reset_mock()

    await db.reset_banned_user(42, until=None)
    assert (await call('/api/me', overview))[1] == {'onboarding': {'status': 'blocked'}}
    assert (await call('/api/application', submit_application, answers))[1] == {'status': 'blocked'}
    await db.release_ban_reset(42)
    status, home = await call('/api/me', overview)
    assert status == 200 and home['preview'] is True and home['needs_review'] is True
    assert home['home']['onboarding']['status'] == 'form'
    assert home['home']['onboarding']['ban_version']
    assert home['registration_required'] is None and 'community_url' not in home['home']
    game = AsyncMock(return_value=web.json_response({'ok': True}))
    assert (await call('/api/dot/status', game))[0] == 403
    assert (await call('/api/register', register_app, {'name': 'Ника'}))[0] == 403
    game.assert_not_awaited()
    assert (await call('/api/application', submit_application, answers))[0] == 409
    answers['ban_version'] = home['home']['onboarding']['ban_version']

    for invalid in (
        {'name': ' '}, {'birth_date': '31.01.2000'}, {'birth_date': '2000-02-31'},
        {'birth_date': '2099-01-01'}, {'birth_date': True},
    ):
        assert (await call('/api/application', submit_application, answers | invalid))[0] == 400

    status, result = await call('/api/application', submit_application, answers)
    assert status == 200 and result['status'] == 'pending'
    assert not await db.has_approved_application(42)
    pending = (await call('/api/me', overview))[1]
    assert pending['preview'] and pending['home']['onboarding']['status'] == 'pending'
    assert 'community_url' not in pending['home']
    assert (await call('/api/dot/status', game))[0] == 403
    user = await db.get_user(42)
    assert user['city'] is None and user['profile_name'] is None and user['birth_date'] is None
    application_id = (await db.pending_applications())[0]['id']
    application = await db.get_application(application_id)
    assert application['answers'] == {'name': 'Ника', 'birth_date': '2000-01-01'}
    review = bot.send_message.call_args
    assert bot.send_message.await_count == 1
    assert review.args[0] == 99
    assert review.kwargs['reply_markup'].inline_keyboard[0][0].callback_data.startswith('application:approve:')
    assert (await call('/api/application', submit_application, answers))[1] == result
    assert bot.send_message.await_count == 1
    assert await db.decide_application(application_id, 99, 'rejected', 'Повтори')
    assert (await db.get_user(42))['birth_date'] is None
    assert (await call('/api/application', submit_application, answers))[1] == result
    application_id = (await db.pending_applications())[0]['id']
    assert await db.decide_application(application_id, 99, 'approved', None)
    user = await db.get_user(42)
    assert user['city'] is None and user['profile_name'] == 'Ника' and user['birth_date'] == '2000-01-01'
    assert (await call('/api/application', submit_application, answers))[1] == {'status': 'admitted'}
    status, home = await call('/api/me', overview)
    assert status == 200 and home['home']['community_url'] == 'https://t.me/+review'
    assert 'preview' not in home
    assert bot.create_chat_invite_link.await_args.kwargs['creates_join_request'] is True
    status, result = await call('/api/register', register_app, {'city': 'Москва', 'city_id': 'p:0'})
    assert status == 200 and result['ok']
    user = await db.get_user(42)
    assert user['city'] == 'Москва' and user['profile_name'] == 'Ника' and user['birth_date'] == '2000-01-01'



async def test_current_role_badges_enrich_game_views_without_changing_seasonal_catalog(db):
    await db.set_role(7, 'moderator')
    await db.execute("UPDATE users SET profile_name='Имя',birth_date='2000-01-01',"
                     "hobbies='Кино',profile_bio='Петербург',avatar_file_id='photo' WHERE user_id=7")
    await db.create_staff_role('styled', 'Team', 30, prefix_color='blue', prefix_emoji='⭐')
    await db.set_role(8, 'styled')
    req = Request(db)
    req.headers = {'Authorization': 'tma ' + signed(date=int(time.time()))}
    payload = {'players': [{'id': 8, 'name': 'Cached name'}]}
    for path in ('/api/sea', '/api/mafia', '/api/community', '/api/seasonal'):
        req.path = path
        result = await protection(req, AsyncMock(return_value=web.json_response(payload)))
        person = json.loads(result.body)['players'][0]
        if path == '/api/seasonal':
            assert 'prefix' not in person
        else:
            assert person['prefix'] == {'text': 'Team', 'color': 'blue', 'emoji': '⭐'}


async def test_profile_save_is_atomic_validated_and_protects_bot_edits(db):
    from community_bot.miniapp import save_profile
    from community_bot.profile_fields import profile_revision

    revision = profile_revision(await db.get_user(7))
    fields = {'profile_name': 'Мария', 'birth_date': '2000-01-01', 'profile_bio': 'Петербург'}
    response = await save_profile(Request(db, body={'fields': fields, 'revision': revision}))
    assert response.status == 200
    user = await db.get_user(7)
    assert all(user[k] == v for k, v in fields.items())
    assert user['bio_auto_warn'] == 2
    assert not user['warnings']
    assert (await db.get_user(8))['birth_date'] is None
    current = profile_revision(user)
    await db.update_profile(7, 'profile_name', 'Изменено в боте')
    assert (await save_profile(Request(db, body={'fields': fields, 'revision': current}))).status == 409
    assert (await db.get_user(7))['profile_name'] == 'Изменено в боте'
    assert (await save_profile(Request(db, body={'fields': fields, 'revision': revision}))).status == 409
    for wrong in [{'age': 25}, {'birth_date': True}, {'birth_date': '2000-02-31'},
                  {'profile_bio': 'x'*281}, {'cookies': 10000},
                  {'reputation': 100}, {'user_id': 8}, {'role': 'owner'}, {'profile_private': 1},
                  {'profile_name': 'Хак', 'birth_date': '2099-01-01'}, {'hobbies': ' '}]:
        with pytest.raises(ValueError):
            await save_profile(Request(db, body={'fields': wrong, 'revision': current}))
    assert (await db.get_user(7))['cookies'] == 110
    assert (await db.get_user(7))['profile_name'] == 'Изменено в боте'


def avatar_request(
    app, user, *chunks, content_type='application/octet-stream', content_length=None,
):
    from aiohttp.test_utils import make_mocked_request

    from community_bot.profile_fields import profile_revision

    async def iter_chunked(size):
        for chunk in chunks:
            for offset in range(0, len(chunk), size):
                yield chunk[offset:offset + size]

    headers = {
        'Authorization': 'tma ' + signed(uid=user['user_id'], date=int(time.time())),
        'Content-Type': content_type,
        'X-Profile-Revision': profile_revision(user),
    }
    if content_length is not None:
        headers['Content-Length'] = str(content_length)
    path = '/api/profile/avatar'
    return make_mocked_request('POST', path, headers=headers, app=app,
                               payload=SimpleNamespace(iter_chunked=iter_chunked))


async def test_avatar_upload_works_without_bot_dm_and_is_visible_to_bot(db):
    from io import BytesIO

    from PIL import Image

    from community_bot.miniapp import avatar, create_app, upload_avatar
    from community_bot.routers.profile import send_profile_card

    raw = BytesIO()
    Image.new('RGBA', (800, 600), (0, 0, 0, 0)).save(raw, 'PNG')
    await db.set_role(7, 'admin')
    app = create_app(db, Request(db).app['settings'], bot=None)
    before = await db.get_user(7)
    req = avatar_request(app, before, raw.getvalue(), content_type='image/x-png')
    replacement = avatar_request(app, before, raw.getvalue())
    responses = await asyncio.gather(protection(req, upload_avatar), protection(replacement, upload_avatar))
    assert sorted(response.status for response in responses) == [200, 409]
    user = await db.get_user(7)
    assert user['avatar_media_type'] == 'photo'
    assert len(await db.fetchall("SELECT key FROM bot_state WHERE key GLOB 'nora-avatar:*'")) == 1
    assert (await db.get_user(8))['avatar_file_id'] is None
    assert (await protection(avatar_request(app, before), upload_avatar)).status == 409
    invalid = avatar_request(app, user, b'<svg>not a photograph</svg>', content_type='image/png')
    assert (await protection(invalid, upload_avatar)).status == 400

    result = await protection(req, avatar)
    assert result.status == 200
    assert result.content_type == 'image/jpeg'
    with Image.open(BytesIO(result.body)) as jpeg:
        assert jpeg.size == (800, 600)
        assert jpeg.getpixel((0, 0)) == (255, 255, 255)
    message = SimpleNamespace(chat=SimpleNamespace(type='private'), from_user=None, answer_photo=AsyncMock())
    await send_profile_card(message, user, app['settings'], editable=True, text='Профиль', db=db)
    assert message.answer_photo.await_args.args[0].data == result.body

    # Replacing it in Telegram removes the stored copy and keeps the old Telegram file_id path.
    await db.update_profile(7, 'avatar_file_id', 'telegram-avatar-file-id')
    assert await db.stored_profile_photo(user['avatar_file_id']) is None
    bot = SimpleNamespace(download=AsyncMock(side_effect=lambda file_id, destination: destination.write(result.body)))
    legacy_app = create_app(db, Request(db).app['settings'], bot=None)
    legacy_app['media_images'].bot = bot
    assert (await protection(avatar_request(legacy_app, user), avatar)).status == 200
    assert bot.download.await_args.args == ('telegram-avatar-file-id',)


async def test_avatar_upload_accepts_64_mb_and_48_megapixels_independently_of_profile_completion(db):
    from io import BytesIO

    from PIL import Image

    from community_bot.miniapp import AVATAR_MAX_BYTES, avatar, create_app, upload_avatar
    from community_bot.profile_fill import profile_fill_percent

    await db.set_role(7, 'admin')
    await db.execute("UPDATE users SET profile_name='Анна', birth_date='2000-01-01', "
                     "hobbies='Кино', profile_bio='Описание' WHERE user_id=7")
    user = await db.get_user(7)
    assert profile_fill_percent(user) == 100

    app = create_app(db, Request(db).app['settings'], bot=None)
    png = BytesIO()
    Image.new('RGB', (8000, 6000), 'red').save(png, 'PNG')
    # Pad the valid PNG to exercise the exact byte boundary.
    raw = png.getvalue().ljust(AVATAR_MAX_BYTES, b'\0')
    png.close()
    rejected = await protection(avatar_request(app, user, content_length=AVATAR_MAX_BYTES + 1), upload_avatar)
    assert rejected.status == 413
    assert '64 МБ' in json.loads(rejected.body)['error']
    assert (await protection(avatar_request(app, user, raw, b'!'), upload_avatar)).status == 413
    assert (await db.get_user(7))['avatar_file_id'] is None

    req = avatar_request(app, user, raw, content_length=len(raw))
    assert (await protection(req, upload_avatar)).status == 200
    photo = (await protection(req, avatar)).body
    with Image.open(BytesIO(photo)) as jpeg:
        assert jpeg.format == 'JPEG'
        assert jpeg.size == (1600, 1200)
    user = await db.get_user(7)
    assert profile_fill_percent(user) == 100


async def test_profile_stats_use_the_bot_reputation_rules(db):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from community_bot.domain import reputation_tier

    req = Request(db)
    response = json.loads((await overview(req)).body)
    tier = reputation_tier(response['user']['reputation'])
    assert response['profile']['daily_actions'] == tier.daily_actions
    assert response['profile']['discount'] == tier.discount
    assert response['profile']['reputation_cap'] == 69
    today = datetime.now(ZoneInfo('Europe/Moscow')).date()
    await db.apply_reputation(7, 8, 5, today)
    response = json.loads((await overview(req)).body)
    assert response['profile']['actions_used'] == 1
    assert response['profile']['actions_left'] == 0


async def test_miniapp_city_screen_and_api_gate(db):
    app_id = await db.create_application(7, {})
    await db.decide_application(app_id, 99, 'approved', None)
    await db.execute("UPDATE users SET city=NULL, age=NULL, birth_date=NULL WHERE user_id=7")
    req = Request(db)
    req.headers = {'Authorization': 'tma ' + signed(date=int(time.time()))}

    req.path = '/api/me'
    initial = await protection(req, overview)
    assert initial.status == 200
    preview = json.loads(initial.body)
    assert preview['preview'] and preview['registration_required']['city'] == ''
    assert 'wallet' not in preview and 'pet' not in preview
    assert json.loads((await protection(req, overview)).body)['preview'] is True

    locked = AsyncMock(return_value=web.json_response({'ok': True}))
    req.path = '/api/profile'
    assert (await protection(req, locked)).status == 403
    locked.assert_not_awaited()

    req.path = '/api/register'
    req.body = {'name': 'Тест', 'birth_date': '2000-01-01', 'city': 'Новосибирск', 'city_id': 'bad-choice'}
    invalid = await protection(req, register_app)
    assert invalid.status == 400
    assert (await db.get_user(7))['city'] is None

    req.body = {'name': 'Тест', 'birth_date': '2000-01-01', 'city': 'Новосибирск', 'city_id': 'p:2'}
    saved = await protection(req, register_app)
    assert saved.status == 200
    assert json.loads(saved.body)['ok'] is True
    assert (await db.get_user(7))['city'] == 'Новосибирск'

    req.path = '/api/me'
    unlocked = await protection(req, overview)
    assert unlocked.status == 200
    assert json.loads(unlocked.body)['user']['city'] == 'Новосибирск'
    assert 'preview' not in json.loads(unlocked.body)


async def test_primary_owner_welcome_preview_does_not_change_account(db):
    req = Request(db)
    req.app['settings'].owner_id = 7
    req.app['settings'].is_owner = lambda uid: uid in {7, 8}
    await db.set_role(7, 'owner')
    assert json.loads((await overview(req)).body)['owner_welcome_preview']
    original = await db.get_user(7)
    assert (await owner_welcome_preview(req)).status == 200
    assert (await db.get_user(7)) == original
    result = json.loads((await overview(req)).body)
    assert not result['owner_welcome_preview']
    assert result['profile']['role']
    assert result['user']['cookies'] == original['cookies']
    other = Request(db, uid=8)
    other.app['settings'] = req.app['settings']
    assert not json.loads((await overview(other)).body)['owner_welcome_preview']
    with pytest.raises(web.HTTPForbidden):
        await owner_welcome_preview(other)


async def test_new_registration_does_not_create_or_approve_chat_application(db):
    req = Request(db, uid=42)
    req.headers = {'Authorization': 'tma ' + signed(uid=42, date=int(time.time()))}
    req.path = '/api/register'
    req.path = '/api/me'
    before = await db.user_count()
    assert json.loads((await protection(req, overview)).body)['preview']
    assert await db.user_count() == before + 1
    req.path = '/api/register'
    for invalid_age in (13, 121, True, '26'):
        req.body = {'name': 'Ника', 'age': invalid_age}
        assert (await protection(req, register_app)).status == 400
    req.body = {'name': 'Ника', 'age': 26}
    assert (await protection(req, register_app)).status == 200
    assert (await protection(req, register_app)).status == 200
    assert await db.user_count() == before + 1
    user = await db.get_user(42)
    assert user['city'] is None and user['birth_date'] is None
    assert not await db.has_approved_application(42)
    assert not await db.has_pending_application(42)
    assert (await db.get_user(42))['avatar_file_id'] is None
    req.path = '/api/dot/status'
    handler = AsyncMock(return_value=web.json_response({'ok': True}))
    assert (await protection(req, handler)).status == 200
    req.path = '/api/me'
    assert json.loads((await protection(req, overview)).body)['user']['age'] == 26


@pytest.mark.parametrize(("role", "visible"), [
    ("member", False), ("tester", False), ("moderator", True), ("admin", True), ("owner", True),
])
async def test_moderation_guide_visibility_from_authenticated_role(db, role, visible):
    await db.set_role(7, role)
    response = json.loads((await overview(Request(db))).body)
    assert response["moderation_guide_available"] is visible


async def test_burrow_publish_once_and_reactions_are_independent(db):
    from uuid import uuid4

    from community_bot import burrow_feed, social_likes

    async def publish(body, request_id):
        return await burrow_feed.publish(Request(db, body={'body': body, 'request_id': str(request_id)}))

    request_id = uuid4()
    assert (await publish('Привет, Нора', request_id)).status == 409
    assert (await db.get_user(7))['cookies'] == 100
    assert (await burrow_feed.page(db, 7))['posts'] == []

    await db.add_cookies(7, 400, 'test')
    first, retry = await asyncio.gather(publish('Привет, Нора', request_id), publish('Привет, Нора', request_id))
    post = json.loads(first.body)['post']
    assert json.loads(first.body) == json.loads(retry.body)
    assert (await db.get_user(7))['cookies'] == 0
    history = await db.list_transactions(7, 5)
    assert [row['amount'] for row in history if row['kind'] == 'burrow_post'] == [-500]
    assert (await publish('Другой пост', request_id)).status == 409

    async def react(uid, kind):
        request = Request(db, uid=uid, body={'kind': kind})
        request.match_info = {'id': str(post['id'])}
        return await burrow_feed.react(request)

    assert (await react(7, 'like')).status == 403
    await asyncio.gather(react(8, 'like'), react(8, 'like'), react(8, 'dislike'))
    result = (await burrow_feed.page(db, 8))['posts'][0]
    assert (result['likes'], result['dislikes'], result['liked'], result['disliked']) == (1, 1, 1, 1)
    assert not (await burrow_feed.page(db, 7))['posts'][0]['liked']
    assert await social_likes.count(db, 7) == 1

    await db.initialize()
    assert (await burrow_feed.page(db, 8))['posts'] == [result]
    assert await social_likes.count(db, 7) == 1


async def test_burrow_page_orders_posts_and_returns_next_cursor(db, monkeypatch):
    from uuid import uuid4

    from community_bot import burrow_feed

    monkeypatch.setattr(burrow_feed, 'PAGE_SIZE', 2)
    await db.add_cookies(7, 1500, 'test')
    for body in ('Первый', 'Второй', 'Третий'):
        await burrow_feed.publish(Request(db, body={'body': body, 'request_id': str(uuid4())}))
    first = await burrow_feed.page(db, 8)
    second = await burrow_feed.page(db, 8, first['next'])
    assert [post['body'] for post in first['posts']] == ['Третий', 'Второй']
    assert [post['body'] for post in second['posts']] == ['Первый']
    assert second['next'] is None
