import asyncio
import json
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from PIL import Image

from community_bot.config import COOKIE_PAYMENT_URL
from community_bot.database import Database
from community_bot.miniapp import confirm, overview, prepare, upload_profile_video
from community_bot.profile_fields import profile_revision
from community_bot.shop_api import product_image, topup_prepare, topup_receipt, upload_video
from community_bot.shop_catalog import SAMPLE_SHOP_PRICES
from community_bot.shop_text import clean_shop_text, plain_shop_text


class Request(dict):
    def __init__(self, env, body=None, uid=7):
        super().__init__(actor={'id': uid, 'first_name': 'Анна'})
        self.app = {'db': env.db, 'settings': env.settings, 'bot': env.bot}
        self.headers = {}
        self.content_type = 'application/json'
        self.body = body or {}

    async def json(self):
        return self.body


@pytest.fixture
async def env(tmp_path):
    db = Database(tmp_path / 'shop.sqlite3')
    await db.initialize()
    for uid in (7, 8):
        await db.ensure_user(uid, username='anna_nora' if uid == 7 else 'boris_nora', telegram_name=f'Участник {uid}')
        await db.update_profile(uid, 'city', 'Санкт-Петербург')
        for key, value in {'profile_name': f'Имя {uid}', 'birth_date': '2000-01-01', 'hobbies': 'Питер',
                           'profile_bio': 'Достаточно длинное описание', 'avatar_file_id': 'test-photo'}.items():
            await db.update_profile(uid, key, value)
        await db.set_cookies(uid, 1000, 7)
    for sku, price in SAMPLE_SHOP_PRICES.items():
        await db.upsert_shop_item(sku, price=price, enabled=1)
    await db.upsert_shop_item('support', category_slug='reputation', title='Поддержка', enabled=1)
    settings = SimpleNamespace(restricted_reputation_threshold=0, timezone='Europe/Moscow',
                               is_owner=lambda uid: uid == 7, owner_ids={7}, moderator_ids=set(),
                               reviewers={7}, community_chat_id=-100123)
    return SimpleNamespace(db=db, settings=settings, bot=None)


async def prepared(env, sku, **extra):
    return json.loads((await prepare(Request(env, {'sku': sku, **extra}))).body)


async def paid(env, token, uid=7, **extra):
    return await confirm(Request(env, {'token': token, **extra}, uid))


@pytest.mark.parametrize('sku,column', [('restore_rep', 'reputation'), ('rep_shield', 'hate_shields'),
                                      ('forgive', 'warnings'),
                                      ('private_profile', 'profile_private'), ('ornate_profile', 'profile_ornate')])
async def test_shared_shop_effects_and_history_are_delivered_once(env, sku, column):
    await env.db.execute('UPDATE users SET reputation=50,warnings=3 WHERE user_id=7')
    before = await env.db.get_user(7)
    q = await prepared(env, sku)
    assert (await env.db.get_user(7))['cookies'] == before['cookies']
    results = await asyncio.gather(paid(env, q['token']), paid(env, q['token']))
    assert sorted(r.status for r in results) == [200, 409]
    after = await env.db.get_user(7)
    assert after[column] != before[column]
    assert after['cookies'] == before['cookies']-q['price']
    tx = await env.db.fetchall("SELECT * FROM transactions WHERE user_id=7 AND kind='shop' AND details=?", (sku,))
    assert len(tx) == 1 and tx[0]['amount'] == -q['price']
    assert 'shop_first' in await env.db.list_achievements(7)


async def test_gift_uses_surcharge_and_changes_only_exact_recipient(env):
    q = await prepared(env, 'rep_shield', recipient='@boris_nora', price=1, target_id=7)
    assert q['recipient'] == 'Имя 8' and q['price'] > 1
    assert (await paid(env, q['token'], uid=8)).status == 409
    assert (await paid(env, q['token'], recipient='@anna_nora')).status == 200
    assert (await env.db.get_user(8))['hate_shields'] == 1
    assert (await env.db.get_user(7))['hate_shields'] == 0
    assert (await env.db.get_user(7))['cookies'] == 1000-q['price']
    assert (await env.db.get_user(8))['cookies'] == 1000
    with pytest.raises(ValueError):
        await prepared(env, 'ornate_profile', recipient='@boris_nora')
    with pytest.raises(ValueError):
        await prepared(env, 'rep_shield', recipient='nobody_else')


@pytest.mark.parametrize('change', ['price', 'item', 'category', 'feature'])
async def test_changed_conditions_reject_confirmation_without_debit(env, change):
    q = await prepared(env, 'video_avatar')
    # Install a server-side fixture upload so the test reaches the transactional quote validation.
    intent = await env.db.get_wallet_intent(7, q['token'])
    payload = dict(intent['payload'], video_file_id='fixture-video')
    await env.db.execute('UPDATE wallet_intents SET payload_json=? WHERE token=?', (json.dumps(payload), q['token']))
    if change == 'price':
        await env.db.upsert_shop_item('video_avatar', price=100)
    elif change == 'item':
        await env.db.upsert_shop_item('video_avatar', enabled=0)
    elif change == 'category':
        await env.db.upsert_shop_category('profile', 'Профиль', enabled=0)
    else:
        await env.db.execute("UPDATE feature_flags SET enabled=0 WHERE key='profile_video'")
    assert (await paid(env, q['token'])).status == 409
    assert (await env.db.get_user(7))['cookies'] == 1000
    assert (await env.db.get_user(7))['avatar_file_id'] == 'test-photo'


async def test_pet_selection_name_and_supplies_use_same_pet_as_bot(env):
    with pytest.raises(ValueError):
        await prepared(env, 'pet_meal')
    q = await prepared(env, 'tamagotchi', species='fox', name='Лиска')
    assert (await paid(env, q['token'], species='dragon', name='Подмена')).status == 200
    pet = await env.db.get_pet(7, settle=False)
    assert pet['species'] == 'fox' and pet['name'] == 'Лиска'
    assert (await paid(env, q['token'])).status == 409
    await env.db.execute('UPDATE pets SET hunger=20,thirst=20 WHERE user_id=7')
    for sku in ('pet_meal', 'pet_drink', 'season_pack'):
        q = await prepared(env, sku)
        assert (await paid(env, q['token'])).status == 200
    pet = await env.db.get_pet(7, settle=False)
    assert pet['hunger'] == 100 and pet['thirst'] == 70
    assert (await env.db.get_user(7))['hate_shields'] == 1
    before = (await env.db.get_user(7))['cookies']
    q = await prepared(env, 'pet_meal')
    assert (await paid(env, q['token'])).status == 409
    assert (await env.db.get_user(7))['cookies'] == before
    with pytest.raises(ValueError):
        await prepared(env, 'tamagotchi', species='cat', name='Второй')


async def test_video_upload_is_actor_bound_and_never_debits_before_confirmation(env):
    env.bot = SimpleNamespace(send_video=AsyncMock(return_value=SimpleNamespace(
        video=SimpleNamespace(file_id='real-video'),
    )))
    q = await prepared(env, 'video_avatar')
    assert (await paid(env, q['token'], video_file_id='forged')).status == 409
    request = Request(env, uid=8)
    request.headers = {'X-Shop-Token': q['token']}
    request.content_type = 'video/mp4'
    request.read = AsyncMock(return_value=b'\x00\x00\x00\x18ftypisom0000')
    assert (await upload_video(request)).status == 409
    env.bot.send_video.assert_not_awaited()
    request['actor']['id'] = 7
    assert (await upload_video(request)).status == 200
    assert (await env.db.get_user(7))['cookies'] == 1000
    assert (await paid(env, q['token'])).status == 200
    assert (await env.db.get_user(7))['avatar_file_id'] == 'real-video'
    assert (await env.db.get_user(7))['avatar_media_type'] == 'video'
    assert (await paid(env, q['token'])).status == 409


async def test_support_requires_server_calculated_amount_and_is_once(env):
    q = await prepared(env, 'support', amount=100, price=1)
    assert q['price'] == 98
    assert (await paid(env, q['token'])).status == 200
    assert (await env.db.get_user(7))['cookies'] == 902
    for amount in (0, -1, True, 1_000_001, '100'):
        with pytest.raises(ValueError):
            await prepared(env, 'support', amount=amount)


async def test_catalogue_sync_repairs_mojibake_and_excludes_disabled_categories(env):
    corrupt = '🐾 Тамагочи'.encode().decode('cp1251')
    await env.db.upsert_shop_category('pets', corrupt, '<b>Талисман</b> сообщества')
    assert (await env.db.get_shop_category('pets'))['title'] == '🐾 Питомец'
    data = json.loads((await overview(Request(env))).body)
    category = next(c for c in data['categories'] if c['id'] == 'pets')
    assert category['title'] == '🐾 Питомец' and category['description'] == 'Питомец сообщества'
    stored = await env.db.fetchone("SELECT title, description FROM shop_categories WHERE slug='pets'")
    assert stored['title'] == corrupt and stored['description'] == '<b>Талисман</b> сообщества'
    assert len(data['species']) == 5
    await env.db.upsert_shop_category('pets', '🐾 Тамагочи', enabled=0)
    data = json.loads((await overview(Request(env))).body)
    assert all(p['category'] != 'pets' for p in data['products'])
    assert all(c['id'] != 'pets' for c in data['categories'])
    with pytest.raises(ValueError):
        await prepared(env, 'pet_drink')


@pytest.mark.parametrize("amount", [50, 1000])
async def test_topup_receipt_uses_existing_review_queue_and_replay_protection(env, monkeypatch, amount):
    monkeypatch.setattr('community_bot.shop_api.notify_cookie_order', AsyncMock())
    env.bot = SimpleNamespace(send_photo=AsyncMock(return_value=SimpleNamespace(
        photo=[SimpleNamespace(file_id='receipt-photo')],
    )))
    q = json.loads((await topup_prepare(Request(env, {'amount': amount}))).body)
    assert q['payment_url'] == COOKIE_PAYMENT_URL
    assert q['rubles'] == amount
    output = BytesIO()
    Image.new('RGB', (50, 50), 'red').save(output, 'PNG')
    request = Request(env)
    request.headers = {'X-Shop-Token': q['token']}
    request.content_type = 'image/png'
    request.read = AsyncMock(return_value=output.getvalue())
    results = await asyncio.gather(topup_receipt(request), topup_receipt(request))
    assert sorted(r.status for r in results) == [200, 409]
    orders = await env.db.pending_cookie_orders()
    assert len(orders) == 1 and orders[0]['amount'] == amount
    assert (await env.db.get_user(7))['cookies'] == 1000
    assert await env.db.review_cookie_order(orders[0]['id'], 7, True)
    assert await env.db.review_cookie_order(orders[0]['id'], 7, True) is None
    assert (await env.db.get_user(7))['cookies'] == 1000 + amount


async def test_custom_topup_and_corrected_receipt(env):
    for invalid in [True, 0, -1, 1.5, "1000", 1_000_001]:
        with pytest.raises(ValueError):
            await topup_prepare(Request(env, {"amount": invalid}))
    result = await topup_prepare(Request(env, {"amount": 1000}))
    assert json.loads(result.body)["rubles"] == 1000
    order_id = await env.db.create_cookie_order(7, 100, 200, "photo", "receipt")
    order = await env.db.review_cookie_order(order_id, 9, True, amount=1000)
    assert order["original_amount"] == 100
    assert (await env.db.get_cookie_order(order_id))["rubles"] == 2000
    assert await env.db.review_cookie_order(order_id, 9, True) is None
    assert (await env.db.get_user(7))["cookies"] == 2000


async def test_product_image_refuses_arbitrary_urls_and_hidden_items(env):
    from aiohttp import web

    await env.db.upsert_shop_item('rep_shield', image='http://169.254.169.254/private')
    request = Request(env)
    request.match_info = {'sku': 'rep_shield'}
    with pytest.raises(web.HTTPNotFound):
        await product_image(request)
    await env.db.upsert_shop_item('rep_shield', image='telegram-file', enabled=0)
    with pytest.raises(web.HTTPNotFound):
        await product_image(request)


def test_shop_text_repairs_only_encoding_and_preserves_healthy_russian_and_html():
    for text in ('🐾 Тамагочи', '🛡 Щит', '✨ Профиль', 'Санкт-Петербург', 'Имя Анна'):
        assert clean_shop_text(text) == text
        try:
            corrupt = text.encode().decode('cp1251')
        except UnicodeError:
            continue
        assert clean_shop_text(corrupt) == text
    assert plain_shop_text('<b>Питомец</b> <tg-emoji emoji-id="1">🐾</tg-emoji>') == 'Питомец 🐾'


async def test_reset_limits_uses_moscow_day_in_both_clients_after_utc_midnight_boundary(env, monkeypatch):
    from datetime import UTC, datetime

    from community_bot.pet_video import PetVideoQueue

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 10, 26, 22, 30, tzinfo=UTC)
            return fixed.astimezone(tz) if tz else fixed.replace(tzinfo=None)

    monkeypatch.setattr('community_bot.database.datetime', Clock)
    for day in ('2026-10-26', '2026-10-27'):
        await env.db.execute('INSERT INTO reputation_actions(actor_id,target_id,delta,action_date,created_at) '
                             'VALUES(7,8,5,?,?)', (day, day+'T12:00:00+00:00'))
    for i in range(5):
        await env.db.execute(
            'INSERT INTO pet_video_deliveries(chat_id,message_id,user_id,day) VALUES (?,?,?,?)',
            (7, 100 + i, 7, '2026-10-27'),
        )
    await env.db.execute(
        'INSERT INTO pet_video_deliveries(chat_id,message_id,user_id,day) VALUES (?,?,?,?)',
        (7, 200, 7, '2026-10-26'),
    )
    await env.db.execute(
        'INSERT INTO pet_video_deliveries(chat_id,message_id,user_id,day) VALUES (?,?,?,?)',
        (8, 300, 8, '2026-10-27'),
    )
    queue = PetVideoQueue(env.db)
    assert not await queue._quota(7, '2026-10-27')
    q = await prepared(env, 'reset_limits')
    assert (await paid(env, q['token'])).status == 200
    rows = await env.db.fetchall('SELECT action_date FROM reputation_actions WHERE actor_id=7')
    assert rows == [{'action_date': '2026-10-26'}]
    assert await queue._quota(7, '2026-10-27')
    remaining = await env.db.fetchall(
        'SELECT user_id,day FROM pet_video_deliveries ORDER BY user_id,day',
    )
    assert remaining == [
        {'user_id': 7, 'day': '2026-10-26'},
        {'user_id': 8, 'day': '2026-10-27'},
    ]


async def test_reset_limits_gift_resets_video_quota_only_for_recipient(env):
    from community_bot.pet_progress import moscow_now
    from community_bot.pet_video import PetVideoQueue

    day = moscow_now().date().isoformat()
    for user_id in (7, 8):
        for i in range(5):
            await env.db.execute(
                'INSERT INTO pet_video_deliveries(chat_id,message_id,user_id,day) VALUES (?,?,?,?)',
                (user_id, 400 + i, user_id, day),
            )
    queue = PetVideoQueue(env.db)
    assert not await queue._quota(7, day)
    assert not await queue._quota(8, day)
    q = await prepared(env, 'reset_limits', recipient='@boris_nora')
    assert (await paid(env, q['token'], recipient='@boris_nora')).status == 200
    assert not await queue._quota(7, day)
    assert await queue._quota(8, day)


async def test_changed_topup_rate_and_foreign_receipt_do_not_create_orders(env):
    q = json.loads((await topup_prepare(Request(env, {'amount': 50}))).body)
    request = Request(env, uid=8)
    request.headers = {'X-Shop-Token': q['token']}
    assert (await topup_receipt(request)).status == 409
    await env.db.set_cookie_shop(rate_rub=2)
    request['actor']['id'] = 7
    assert (await topup_receipt(request)).status == 409
    assert await env.db.pending_cookie_orders() == []
    assert (await env.db.get_user(7))['cookies'] == 1000



async def test_reset_limits_restores_song_daily_count_but_never_60s_cooldown(env):
    from community_bot.routers import song_requests as songs

    day = songs.moscow_now().date().isoformat()
    await env.db.set_bot_state(songs._daily_key(7, day), "5")
    await env.db.set_bot_state("nora_ai_daily:7", json.dumps({"day": day, "used": 4}))
    await env.db.set_bot_state("song:last_user:7", "1000")
    await env.db.set_bot_state("song:last_chat:-100123", "1000")
    assert await songs._daily_used(env.db, 7) == 5
    assert await songs._quota_error(env.db, 7)

    quote = await prepared(env, "reset_limits")
    assert (await paid(env, quote["token"])).status == 200
    assert await songs._daily_used(env.db, 7) == 0
    assert await env.db.get_bot_state("nora_ai_daily:7") is None
    assert await songs._quota_error(env.db, 7) is None
    assert await env.db.get_bot_state("song:last_user:7") == "1000"
    assert await env.db.get_bot_state("song:last_chat:-100123") == "1000"


async def test_gift_reset_limits_only_resets_recipient_song_quota(env):
    from community_bot.routers import song_requests as songs

    day = songs.moscow_now().date().isoformat()
    for uid in (7, 8):
        await env.db.set_bot_state(songs._daily_key(uid, day), "5")
        await env.db.set_bot_state(f"nora_ai_daily:{uid}", json.dumps({"day": day, "used": 4}))
        await env.db.set_bot_state(f"song:last_user:{uid}", "1000")
    quote = await prepared(env, "reset_limits", recipient="@boris_nora")
    assert (await paid(env, quote["token"], recipient="@boris_nora")).status == 200
    assert await songs._daily_used(env.db, 7) == 5
    assert await songs._daily_used(env.db, 8) == 0
    assert await env.db.get_bot_state("nora_ai_daily:7") is not None
    assert await env.db.get_bot_state("nora_ai_daily:8") is None
    assert await env.db.get_bot_state("song:last_user:7") == "1000"
    assert await env.db.get_bot_state("song:last_user:8") == "1000"


async def test_video_avatar_is_one_purchase_at_fixed_price_and_switches_without_debit(env):
    await env.db.execute('UPDATE users SET reputation=90 WHERE user_id=7')
    q1, q2 = await asyncio.gather(prepared(env, 'video_avatar'), prepared(env, 'video_avatar'))
    assert q1['price'] == q2['price'] == 50 and q1['fixed_price'] and not q1['needs_video']
    responses = await asyncio.gather(paid(env, q1['token']), paid(env, q2['token']))
    assert sorted(r.status for r in responses) == [200, 409]
    user = await env.db.get_user(7)
    assert (user['cookies'], user['avatar_file_id']) == (950, 'test-photo')

    env.bot = SimpleNamespace(send_video=AsyncMock(side_effect=[
        SimpleNamespace(video=SimpleNamespace(file_id='new-video-1')),
        SimpleNamespace(video=SimpleNamespace(file_id='new-video-2')),
    ]))

    async def upload(uid, *, stale=False, raw=b'\x00\x00\x00\x18ftypisom0000'):
        req = Request(env, uid=uid)
        req.app['avatar_uploads'] = asyncio.Semaphore(2)
        req.headers = {'X-Profile-Revision': '' if stale else profile_revision(await env.db.get_user(uid))}
        req.content_type = 'video/mp4'
        req.read = AsyncMock(return_value=raw)
        return await upload_profile_video(req)

    assert (await upload(8)).status == 403
    assert (await upload(7, stale=True)).status == 409
    assert (await upload(7, raw=b'invalid')).status == 400
    env.bot.send_video.assert_not_awaited()
    assert (await upload(7)).status == 200
    user = await env.db.get_user(7)
    assert (user['avatar_file_id'], user['avatar_media_type']) == ('new-video-1', 'video')
    assert await env.db.save_self_profile(7, {}, profile_revision(user), photo=b'new-photo')
    user = await env.db.get_user(7)
    assert user['avatar_media_type'] == 'photo'
    assert await env.db.stored_profile_photo(user['avatar_file_id']) == b'new-photo'
    assert (await upload(7)).status == 200
    user = await env.db.get_user(7)
    assert (user['cookies'], user['avatar_file_id'], user['avatar_media_type']) == (950, 'new-video-2', 'video')
    rows = await env.db.fetchall("SELECT amount FROM transactions WHERE user_id=7 AND details='video_avatar'")
    assert [row['amount'] for row in rows] == [-50]
    with pytest.raises(ValueError, match='уже куплен'):
        await prepared(env, 'video_avatar')
    await env.db.execute("UPDATE feature_flags SET enabled=0 WHERE key='profile_video'")
    assert (await upload(7)).status == 403
    assert env.bot.send_video.await_count == 2


async def test_avatar_rollout_keeps_legacy_buyers_and_sets_existing_database_price(env):
    await env.db.execute("DELETE FROM bot_state WHERE key='permanent_video_avatar_v1'")
    await env.db.upsert_shop_item('video_avatar', price=10)
    await env.db.execute("INSERT INTO transactions(user_id,amount,kind,details,created_at) "
                         "VALUES (7,-10,'shop','video_avatar','2026-12-01')")
    await env.db.execute("UPDATE users SET avatar_media_type='video' WHERE user_id=8")
    restarted = Database(env.db.path)
    await restarted.initialize()
    assert (await restarted.get_shop_item('video_avatar'))['price'] == 50
    assert await restarted.owns_video_avatar(7)  # Already switched back to a photo before rollout.
    assert await restarted.owns_video_avatar(8)  # Previously assigned a video without a purchase row.
    user = await restarted.get_user(8)
    assert await restarted.save_self_profile(8, {}, profile_revision(user), photo=b'replacement-photo')
    assert await restarted.owns_video_avatar(8)
    assert (await restarted.get_user(7))['cookies'] == 1000
    assert (await restarted.get_user(8))['cookies'] == 1000


@pytest.mark.parametrize('sku,stat', [('pet_meal', 'hunger'), ('pet_drink', 'thirst')])
async def test_paid_pet_care_reports_only_own_committed_gain(env, sku, stat):
    for uid in (7, 8):
        assert (await env.db.purchase_pet(uid, 'fox', 'Лиска', 1))[0]
    await env.db.execute('UPDATE pets SET hunger=95, thirst=95')
    own = await prepared(env, sku)
    response = await paid(env, own['token'])
    assert response.status == 200 and json.loads(response.body)['care_gain'] == {stat: 5}
    duplicate = await paid(env, own['token'])
    assert duplicate.status == 409 and 'care_gain' not in json.loads(duplicate.body)
    gift = await prepared(env, sku, recipient='@boris_nora')
    response = await paid(env, gift['token'])
    assert response.status == 200 and 'care_gain' not in json.loads(response.body)
    assert (await env.db.get_pet(8, settle=False))[stat] == 100
