import json
from datetime import UTC, datetime, timedelta
from io import BytesIO
from types import SimpleNamespace

import pytest
from aiohttp import web
from PIL import Image

from community_bot import social_likes
from community_bot.community_api import day_window, directory, presence, status
from community_bot.database import Database
from community_bot.social_profiles import avatar, heartbeat


@pytest.fixture
async def env(tmp_path):
    db = Database(tmp_path / 'community.db')
    await db.initialize()
    await db.create_staff_role('event', 'Ивент-менеджер', 30, [])
    await db.create_staff_role('helper', 'Хелпер', 20, [])
    for uid in range(1, 65):
        await db.ensure_user(uid, f'person{uid}', f'Участник {uid}')
        await db.execute("UPDATE users SET avatar_file_id='photo',moderator_note='PRIVATE' WHERE user_id=?", (uid,))
        if uid < 64:
            await db.record_activity(uid, -100, False)
    await db.set_role(2, 'admin')
    await db.set_role(3, 'event')
    await db.set_role(4, 'helper')
    await db.update_profile(5, 'profile_name', 'Алёна Норская')
    settings = SimpleNamespace(
        is_owner=lambda uid: uid == 1, owner_ids=frozenset({1}), moderator_ids={6}, community_chat_id=-100,
    )
    return SimpleNamespace(db=db, settings=settings)


class Request(dict):
    def __init__(self, env, uid=5, query=None, target='2'):
        super().__init__(actor={'id': uid})
        self.app = {'db': env.db, 'settings': env.settings, 'bot': None}
        self.query = query or {}
        self.match_info = {'user_id': target}


async def test_directory_unicode_pagination_known_members_and_private_fields(env):
    first = json.loads((await directory(Request(env))).body)
    assert first['total'] == 63 and len(first['items']) == 50 and first['next_offset'] == 50
    second = json.loads((await directory(Request(env, query={'offset': '50'}))).body)
    assert len(second['items']) == 13 and second['next_offset'] is None
    assert not set(p['id'] for p in first['items']) & set(p['id'] for p in second['items'])
    for q in ('АЛЕНА', 'НОРСК', '@person5'):
        found = json.loads((await directory(Request(env, query={'q': q}))).body)
        assert 5 in [p['id'] for p in found['items']]
    assert 'PRIVATE' not in json.dumps(first) and 'avatar_file_id' not in json.dumps(first)
    with pytest.raises(web.HTTPBadRequest):
        await directory(Request(env, query={'offset': '-1'}))
    assert not json.loads((await directory(Request(env, query={'q': "%'; DROP TABLE users;--"}))).body)['items']


async def test_directory_user_total_matches_admin_independent_of_search_and_blocks(env):
    # A registered Mini App user need not have joined the Telegram group.
    await env.db.execute("UPDATE users SET profile_name='Новый',city='Петербург',birth_date='2000-01-01' "
                         "WHERE user_id=64")
    await env.db.execute("UPDATE users SET profile_name='Другой',city='Петербург',birth_date='2000-01-01' "
                         "WHERE user_id=63")
    await env.db.execute("UPDATE users SET profile_name='Бан',city='Петербург',birth_date='2000-01-01' "
                         "WHERE user_id=62")
    await env.db.set_bot_state('ban_reset:62', json.dumps({'until': None}))
    await env.db.ensure_user(65, 'WeatherBot', 'Weather')
    await env.db.execute("UPDATE users SET profile_name='Bot',city='Петербург',birth_date='2000-01-01' "
                         "WHERE user_id=65")
    found = json.loads((await directory(Request(env, query={'q': 'Новый'}))).body)
    admin_total = (await env.db.dashboard_stats())['users']
    assert admin_total == 65
    assert found['user_total'] == admin_total and found['total'] == 1
    assert [p['id'] for p in found['items']] == [64]
    await env.db.execute("INSERT INTO mini_friend_blocks VALUES(64,5,'token','now')")
    blocked = json.loads((await directory(Request(env, query={'q': 'Новый'}))).body)
    assert blocked['user_total'] == admin_total and blocked['total'] == 0
    banned = json.loads((await directory(Request(env, query={'q': 'Бан'}))).body)
    assert banned['user_total'] == admin_total and banned['total'] == 0
    all_people = json.loads((await directory(Request(env, query={'limit': '1'}))).body)
    assert all_people['user_total'] == admin_total and len(all_people['items']) == 1
    await env.db.ensure_user(66, 'newperson', 'New person')
    updated = json.loads((await directory(Request(env, query={'limit': '1'}))).body)
    assert updated['user_total'] == (await env.db.dashboard_stats())['users'] == 66


async def test_board_today_top_five_actual_yesterday_reward_no_new_credit(env):
    today, yesterday = day_window()
    await env.db.execute('DELETE FROM daily_scores')
    for uid in range(1, 16):
        await env.db.execute('INSERT INTO daily_scores VALUES(?,?,?,?)', (uid, yesterday.isoformat(), -100, 20))
    for uid in range(16, 24):
        await env.db.execute('INSERT INTO daily_scores VALUES(?,?,?,?)', (uid, today.isoformat(), -100, 100-uid))
    await env.db.execute('INSERT INTO daily_scores VALUES(?,?,?,?)', (17, yesterday.isoformat(), -999, 999))
    await env.db.execute('INSERT INTO daily_scores VALUES(?,?,?,?)', (18, yesterday.isoformat(), -100, 0))
    for uid in (1, 2, 6):
        await env.db.execute('INSERT INTO daily_scores VALUES(?,?,?,?)', (uid, today.isoformat(), -100, 500 - uid))
    initial = json.loads((await status(Request(env))).body)
    assert [p['id'] for p in initial['leaders']] == [6, 16, 17, 18, 19]
    assert initial['winner'] is None and not initial['awarded']
    assert initial['boards']['messages'] == initial['leaders']
    assert initial['boards']['likes'] == []
    await social_likes.give(env.db, 16, 18)
    await social_likes.give(env.db, 17, 18)
    await social_likes.give(env.db, 18, 17)
    await env.db.set_bot_state(social_likes.COUNT_PREFIX + '18', '50')
    await env.db.update_profile(17, 'profile_private', 1)
    # Recipient comes from ledger, even if ranking was corrected later.
    await env.db.add_cookies(3, 50, 'daily_chat', yesterday.isoformat())
    for _ in range(2):
        result = json.loads((await status(Request(env))).body)
        assert (result['winner']['id'], result['winner']['amount']) == (3, 50)
        assert result['day'] == today.isoformat()
        assert result['winner_day'] == yesterday.isoformat()
        assert [(item['id'], item['likes']) for item in result['boards']['likes']] == [(18, 50)]
        messages = {item['id']: item['likes'] for item in result['boards']['messages']}
        assert messages[17] is None and messages[18] == 50
        assert [(item['id'], item['cookies']) for item in result['boards']['cookies']] == [(3, 50)]
        assert result['boards']['cookies'][0]['likes'] == 0
    assert (await env.db.get_user(3))['cookies'] == 50
    assert [p['id'] for p in result['staff']] == [1, 2, 6, 3, 4]


async def test_blocks_privacy_presence_and_thumbnail(env):
    await env.db.execute("UPDATE users SET profile_private=1 WHERE user_id=2")
    found = json.loads((await directory(Request(env, query={'q': '@person2'}))).body)
    assert not next(p for p in found['items'] if p['id'] == 2)['has_avatar']
    await heartbeat(env.db, 3, 'a' * 20, 1, True)
    await heartbeat(env.db, 2, 'b' * 20, 1, True)
    online = json.loads((await presence(Request(env))).body)
    assert online['3']['online'] and not online['2']['online']
    assert online['2']['last_seen'] is None and online['2']['last_exit'] is None
    await heartbeat(env.db, 3, 'a' * 20, 2, False)
    directory_result = json.loads((await directory(Request(env, query={'q': '@person3'}))).body)
    visible = next(p for p in directory_result['items'] if p['id'] == 3)['presence']
    assert visible['visible'] and not visible['online']
    assert visible['last_exit'] is not None and visible['last_exit'] == visible['last_seen']
    staff = json.loads((await status(Request(env))).body)['staff']
    assert [p['id'] for p in staff] == [1, 2, 6, 3, 4]
    await env.db.execute("INSERT INTO mini_friend_blocks VALUES(3,5,'token','now')")
    assert '3' not in json.loads((await presence(Request(env))).body)
    assert 3 not in [p['id'] for p in json.loads(
        (await directory(Request(env, query={'q': '@person3'}))).body)['items']]
    req = Request(env, query={'size': 'thumb'}, target='4')
    raw = BytesIO()
    Image.new('RGB', (500, 300), 'red').save(raw, 'JPEG')

    class Bot:
        async def download(self, file_id, destination):
            destination.write(raw.getvalue())

    req.app['bot'] = Bot()
    response = await avatar(req)
    with Image.open(BytesIO(response.body)) as photo:
        assert photo.size == (96, 58)


def test_midnight_is_moscow_not_utc():
    before, previous = day_window(datetime(2026, 10, 28, 20, 59, tzinfo=UTC))
    after, yesterday = day_window(datetime(2026, 10, 28, 21, 0, tzinfo=UTC))
    assert after == before + timedelta(days=1)
    assert yesterday == before and previous == before - timedelta(days=1)


async def test_bot_accounts_excluded_from_directory_board_and_direct_profiles(env):
    await env.db.ensure_user(20, 'WeatherBot', 'Weather')
    await env.db.ensure_user(21, None, 'Another Bot')
    await env.db.set_bot_state('telegram_is_bot:21', '1')
    found = json.loads((await directory(Request(env))).body)
    assert not {20, 21} & {p['id'] for p in found['items']}
    board = json.loads((await status(Request(env))).body)
    assert not {20, 21} & {p['id'] for p in board['leaders']}
    with pytest.raises(web.HTTPNotFound):
        await avatar(Request(env, target='21'))


async def test_bot_identity_from_telegram_and_friend_lists(env):
    from aiogram.types import User

    from community_bot.friends_api import snapshot
    from community_bot.helpers import register_telegram_user

    await register_telegram_user(env.db, User(id=22, is_bot=True, first_name='Robot'))
    await env.db.execute(
        "INSERT INTO mini_friendships VALUES(5,22,5,'accepted','token','now','now',0,9999999999)"
    )
    result = await snapshot(env.db, env.settings, 5)
    assert 22 not in [item['id'] for item in result['friends']]
    assert await env.db.get_bot_state('telegram_is_bot:22') == '1'


async def test_directory_sorts_online_then_recent_activity_before_pagination_and_hides_private_time(env, monkeypatch):
    from community_bot import social_profiles

    monkeypatch.setattr(social_profiles.time, 'time', lambda: 1000.)
    for uid, seen, online in [(8, 999, True), (3, 970, True), (9, 950, False),
                              (10, 800, False), (11, 800, False), (4, 700, False), (2, 1000, True)]:
        session = str(uid).zfill(20)
        await heartbeat(env.db, uid, session, 1, True, now=seen)
        if not online:
            await heartbeat(env.db, uid, session, 2, False, now=seen)
    await env.db.execute("UPDATE users SET profile_name='Одинаково' WHERE user_id IN (10,11)")
    await env.db.execute("UPDATE users SET profile_private=1 WHERE user_id=2")
    for query in ('', '@person'):
        first = json.loads((await directory(Request(env, query={'q': query, 'limit': '3'}))).body)
        second = json.loads((await directory(Request(env, query={'q': query, 'limit': '3', 'offset': '3'}))).body)
        assert [p['id'] for p in first['items']] == [8, 3, 9]
        assert [p['id'] for p in second['items']] == [10, 11, 4]
        assert first['next_offset'] == 3
    hidden = json.loads((await directory(Request(env, query={'q': '@person2'}))).body)
    item = next(p for p in hidden['items'] if p['id'] == 2)
    assert item['presence']['online'] is False
    assert item['presence']['last_seen'] is None
