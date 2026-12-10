import asyncio
import json
from datetime import UTC, datetime
from io import BytesIO
from types import SimpleNamespace

import pytest
from aiogram import Bot
from aiogram.client.session.base import BaseSession
from aiogram.types import Chat, File, Message, PhotoSize, User
from aiohttp import web
from PIL import Image

from community_bot.admin_text import compose
from community_bot.admin_web import ACTIVE, AdminBridge, safe_html
from community_bot.database import Database


class TelegramSession(BaseSession):
    def __init__(self):
        super().__init__()
        self.calls = []
        self.members = {}
        output = BytesIO()
        Image.new('RGB', (64, 64), 'red').save(output, 'JPEG')
        self.media = output.getvalue()

    async def close(self):
        pass

    async def make_request(self, bot, method, timeout=None):  # noqa: ASYNC109 - BaseSession interface
        self.calls.append(method)
        name = method.__api_method__
        if name == 'getMe':
            return User(id=bot.id, is_bot=True, first_name='Нора', username='nora_test_bot')
        if name == 'createChatInviteLink':
            return SimpleNamespace(invite_link='https://t.me/+request')
        if name == 'getChatMember':
            return self.members.get(method.user_id, SimpleNamespace(status='member'))
        if name == 'restrictChatMember':
            self.members[method.user_id] = SimpleNamespace(
                status='restricted' if not method.permissions.can_send_messages else 'member',
                can_send_messages=method.permissions.can_send_messages,
            )
        if name in {'banChatMember', 'unbanChatMember'}:
            self.members[method.user_id] = SimpleNamespace(status='kicked' if name == 'banChatMember' else 'left')
        if name == 'getFile':
            return File(file_id=method.file_id, file_unique_id='fixture', file_size=len(self.media),
                        file_path='photos/local.jpg')
        if name.startswith('send'):
            mid = len(self.calls)+100
            extra = {}
            if name == 'sendPhoto':
                extra['photo'] = [PhotoSize(file_id='telegram-uploaded-photo', file_unique_id='fixture',
                                            width=64, height=64)]
            return Message(message_id=mid, date=datetime.now(UTC),
                           chat=Chat(id=method.chat_id, type='private' if method.chat_id > 0 else 'supergroup'),
                           from_user=User(id=bot.id, is_bot=True, first_name='Нора'),
                           text=getattr(method, 'text', None), caption=getattr(method, 'caption', None),
                           caption_entities=getattr(method, 'caption_entities', None), **extra)
        return True

    async def stream_content(self, url, headers=None, timeout=30, chunk_size=65536, raise_for_status=True):  # noqa: ASYNC109
        yield self.media


@pytest.fixture
async def env(tmp_path):
    db = Database(tmp_path / 'admin.db')
    await db.initialize()
    for uid in (7, 8, 9):
        await db.ensure_user(uid, telegram_name=f'Участник {uid}')
    settings = SimpleNamespace(owner_id=7, owner_ids=frozenset({7}), moderator_ids=frozenset(),
                               reviewers=frozenset({7}), is_owner=lambda uid: uid == 7,
                               restricted_reputation_threshold=0, timezone='Europe/Moscow',
                               community_chat_id=-100123, community_invite_url='', cookie_price_rub=1)
    telegram = TelegramSession()
    bot = Bot('123456:isolated-fake-key', session=telegram)
    bridge = AdminBridge(db, settings, bot, {'restart_stop': asyncio.Event()})
    yield SimpleNamespace(db=db, bridge=bridge, bot=bot, telegram=telegram,
                          actor={'id': 7, 'first_name': 'Владелец'}, settings=settings)
    await bridge.dispatcher.storage.close()
    await bot.session.close()


def button(view, label):
    found = [b for card in view['cards'] for row in card['buttons'] for b in row
             if label in b['text'] and 'action' in b]
    assert found, f'Missing {label}: {[c["html"] for c in view["cards"]]}'
    return {'action': found[0]['action'], 'version': view['version']}


async def click(env, view, label):
    return await env.bridge.action(env.actor, button(view, label))


async def text(env, view, value, **extra):
    return await env.bridge.input(env.actor, {'form': view['form'], 'version': view['version'], 'text': value, **extra})


async def navigate(env, view, section):
    target = next(item for item in view['workspace']['navigation'] if item['id'] == section)
    return await env.bridge.action(env.actor, {'action': target['action'], 'version': view['version']})


async def test_widget_test_uses_owner_only_one_use_control_and_sends_to_self(env):
    await env.db.set_role(8, 'admin')
    non_owner = await env.bridge.open({'id': 8, 'first_name': 'Администратор'})
    assert all(t['id'] != 'widget-notification-test' for t in non_owner['workspace']['tools'])

    view = await env.bridge.open(env.actor)
    tool = next(t for t in view['workspace']['tools'] if t['id'] == 'widget-notification-test')
    action = {'action': tool['action'], 'version': view['version']}
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action({'id': 8}, action)
    result = await env.bridge.action(env.actor, action)
    assert result['workspace']['screen'] == 'admin:panel'
    assert any('отправлен в личный чат' in n for n in result['notices'])
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, action)
    (sent,) = [method for method in env.telegram.calls if method.__api_method__ == 'sendWidget']
    assert sent.chat_id == env.actor['id'] and sent.disable_notification is False


async def test_lobby_publication_uses_one_use_admin_controls(env):
    from unittest.mock import AsyncMock

    env.bot._nora_lobby_widget = SimpleNamespace(publish=AsyncMock(return_value='Лобби закреплено'))
    root = await env.bridge.open(env.actor)
    content = await navigate(env, root, 'content')
    preview = await click(env, content, 'Лобби NORA')
    env.bot._nora_lobby_widget.publish.assert_not_awaited()
    action = button(preview, 'Опубликовать и закрепить')
    await env.bridge.action(env.actor, action)
    env.bot._nora_lobby_widget.publish.assert_awaited_once()
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, action)


async def test_lobby_publication_rechecks_permissions(env):
    from unittest.mock import AsyncMock

    from community_bot.routers.private import admin_lobby_widget

    callback = SimpleNamespace(message=AsyncMock(), answer=AsyncMock(), from_user=SimpleNamespace(id=9),
                               data='admin:lobby:publish')
    env.bot._nora_lobby_widget = SimpleNamespace(publish=AsyncMock())
    await admin_lobby_widget(callback, env.db, env.settings, env.bot)
    env.bot._nora_lobby_widget.publish.assert_not_awaited()
    callback.answer.assert_awaited_with('Недостаточно прав.', show_alert=True)


async def test_lobby_admin_delivers_shared_widget_after_direct_rejection(env, monkeypatch):
    from aiogram.exceptions import TelegramBadRequest

    from community_bot.lobby_widget import LobbyWidget
    from community_bot.message_widgets import SendSharedWidget, SendWidget

    original = env.telegram.make_request
    sent = []

    async def transport(bot, method, timeout=None):  # noqa: ASYNC109
        sent.append(method)
        if method.__api_method__ == 'getMe':
            return User(id=bot.id, is_bot=True, first_name='Nora', username='nora_test_bot')
        if method.__api_method__ == 'getChatMemberCount':
            return 125
        if isinstance(method, SendWidget) and method.chat_id < 0:
            raise TelegramBadRequest(method=method, message='INPUT_MEDIA_WIDGET_NOT_ALLOWED')
        if isinstance(method, (SendWidget, SendSharedWidget)):
            return Message(message_id=50 if method.chat_id > 0 else 60, date=datetime.now(UTC),
                           chat=Chat(id=method.chat_id, type='private' if method.chat_id > 0 else 'supergroup'),
                           widget={'id': 'shared-id'})
        return await original(bot, method, timeout)

    monkeypatch.setattr(env.telegram, 'make_request', transport)
    env.bot._nora_lobby_widget = LobbyWidget({'db': env.db, 'bot': env.bot,
                                            'settings': env.settings, 'nora_lobby': {}})
    root = await env.bridge.open(env.actor)
    preview = await click(env, await navigate(env, root, 'content'), 'Лобби NORA')
    result = await click(env, preview, 'Опубликовать и закрепить')
    assert any('опубликовано и закреплено' in c['html'] for c in result['cards'])
    assert [(m.chat_id, m.widget_id) for m in sent if isinstance(m, SendSharedWidget)] == [(-100123, 'shared-id')]
    assert any(m.__api_method__ == 'pinChatMessage' and m.message_id == 60 for m in sent)


async def test_workspace_navigation_invalidates_drafts_and_cannot_replay(env):
    root = await env.bridge.open(env.actor)
    people = await navigate(env, root, 'people')
    view = await click(env, people, 'Найти')
    old_form = {'form': view['form'], 'version': view['version'], 'text': '8'}
    target = next(item for item in view['workspace']['navigation'] if item['id'] == 'settings')
    action = {'action': target['action'], 'version': view['version']}
    settings = await env.bridge.action(env.actor, action)
    assert settings['workspace']['section'] == 'settings'
    assert settings['state'] is None
    assert any(b.get('kind') == 'toggle' for c in settings['cards'] for row in c['buttons'] for b in row)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.input(env.actor, old_form)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, action)
    assert not env.telegram.calls


async def test_workspace_profile_and_role_have_direct_return_paths(env):
    view = await click(env, await navigate(env, await env.bridge.open(env.actor), 'people'), 'Профили')
    view = await click(env, view, 'Участник 8')
    assert view['cards'][0]['member']['id'] == 8
    assert view['cards'][0]['member']['cookies'] == 0
    buttons = [b for c in view['cards'] for row in c['buttons'] for b in row]
    assert {b['group'] for b in buttons} >= {'profile', 'wallet', 'moderation', 'roles', 'danger'}
    view = await click(env, view, 'Роль и права')
    assert 'Текущая роль' in view['cards'][0]['html']
    view = await click(env, view, 'Профиль и печеньки')
    assert 'Баланс' in view['cards'][0]['html']
    view = await click(env, view, 'Начислить')
    view = await text(env, view, '12')
    assert view['cards'][0]['member']['cookies'] == 12
    assert view['state'] is None
    assert [m.__api_method__ for m in env.telegram.calls] == ['getMe', 'sendWidget']
    assert env.telegram.calls[-1].chat_id == 8
    assert '12' in json.loads(env.telegram.calls[-1].chat_data)['p']['details']
    role = await click(env, view, 'Роль и права')
    await click(env, role, 'Модератор')
    assert (await env.db.get_user(8))['role'] == 'moderator'
    sent = [m for m in env.telegram.calls if m.__api_method__ == 'sendWidget']
    assert len(sent) == 2 and all(m.chat_id == 8 for m in sent)
    state = json.loads(sent[-1].chat_data)
    assert state['n'] == 1 and state['p']['title'] == 'Изменение роли'



async def test_workspace_directory_identity_and_avatar_metadata_without_file_ids(env):
    await env.db.execute(
        "UPDATE users SET username='anna',profile_name=?,avatar_file_id='fake-avatar',"
        "avatar_media_type='photo' WHERE user_id=8", ('Очень длинное имя участника ' * 3,),
    )
    await env.db.execute(
        "UPDATE users SET avatar_file_id='fake-video',avatar_media_type='video' WHERE user_id=9",
    )
    view = await click(env, await navigate(env, await env.bridge.open(env.actor), 'people'), 'Профили')
    people = {b['person']['id']: b['person'] for c in view['cards'] for row in c['buttons'] for b in row
              if b.get('kind') == 'user'}
    assert people[8] == {'id': 8, 'name': 'Очень длинное имя участника ' * 3,
                         'username': 'anna', 'has_avatar': True, 'prefix': None}
    assert people[9]['username'] is None and people[9]['has_avatar'] is False
    assert people[7]['has_avatar'] is False
    assert 'fake-avatar' not in json.dumps(view) and 'fake-video' not in json.dumps(view)
    view = await click(env, view, 'Очень длинное')
    assert view['cards'][0]['member']['has_avatar'] is True
    view = await click(env, await navigate(env, view, 'people'), 'Права')
    view = await click(env, view, 'Назначить человеку')
    assert any(b.get('person', {}).get('username') == 'anna'
               for c in view['cards'] for row in c['buttons'] for b in row)
    assert not env.telegram.calls  # Photos use the existing authenticated avatar route on demand.


async def test_member_moderation_requires_confirmation_and_uses_main_chat(env):
    view = await click(env, await navigate(env, await env.bridge.open(env.actor), 'people'), 'Профили')
    view = await click(env, view, 'Участник 8')
    view = await click(env, view, 'Выдать мут')
    assert view['workspace']['form_target']['id'] == 8
    view = await text(env, view, '1h флуд')
    view = await text(env, await click(env, view, 'Снять мут'), 'ошибка')
    await env.db.add_cookies(8, 42, 'fixture')
    await env.db.update_profile(8, 'profile_name', 'Анна')
    confirmation = await click(env, view, 'Забанить')
    with pytest.raises(ValueError, match='Подтвердите сброс'):
        await text(env, confirmation, '7d спам')
    assert (await env.db.get_user(8))['cookies'] == 42
    view = await text(env, confirmation, '7d спам', confirmed=True)
    assert view['cards'][0]['member']['banned'] is True
    assert view['cards'][0]['member']['ban_until']
    assert view['cards'][0]['member']['cookies'] == 0
    assert not (await env.db.get_user(8))['profile_name']
    with pytest.raises(web.HTTPConflict):
        await text(env, confirmation, '7d спам', confirmed=True)
    view = await text(env, await click(env, view, 'Разбанить'), 'срок пересмотрен')
    assert view['cards'][0]['member']['banned'] is False
    methods = [m for m in env.telegram.calls if m.__api_method__ in {
        'restrictChatMember', 'banChatMember', 'unbanChatMember',
    }]
    assert [m.__api_method__ for m in methods] == [
        'restrictChatMember', 'restrictChatMember', 'banChatMember', 'unbanChatMember',
    ]
    assert all(m.chat_id == env.settings.community_chat_id and m.user_id == 8 for m in methods)
    assert methods[0].permissions.can_send_messages is False and methods[1].permissions.can_send_messages is True
    assert methods[0].until_date and methods[2].until_date and methods[-1].only_if_banned
    logs = await env.db.fetchall(
        "SELECT action,reason FROM admin_audit_log WHERE actor_id=7 AND target='8' ORDER BY id",
    )
    assert [(row['action'], row['reason']) for row in logs] == [
        ('mute', 'флуд'), ('unmute', 'ошибка'), ('ban', 'спам'), ('unban', 'срок пересмотрен'),
    ]


async def test_member_wallet_deduction_is_atomic_and_reputation_is_editable(env):
    await env.db.execute("UPDATE users SET username='anya',profile_name='Анна' WHERE user_id=8")
    await env.db.add_cookies(8, 7, 'fixture')
    view = await navigate(env, await env.bridge.open(env.actor), 'people')
    tool = next(item for item in view['workspace']['tools'] if item['id'] == 'search')
    search = await env.bridge.action(env.actor, {'action': tool['action'], 'version': view['version']})
    view = await click(env, await text(env, search, '@ANYA'), 'Анна')
    view = await click(env, view, 'Списать печеньки')
    view = await text(env, view, '8')
    assert view['form'] and 'недостаточно печенек' in view['cards'][0]['html']
    view = await text(env, view, '3')
    assert view['cards'][0]['member']['cookies'] == 4
    view = await text(env, await click(env, view, 'Репутация'), '22')
    assert view['cards'][0]['member']['reputation'] == 22
    results = await asyncio.gather(*(env.db.remove_admin_cookies(8, 4, 7) for _ in range(2)))
    assert sorted(results) == [False, True]


async def test_member_mute_permission_does_not_grant_wallet_profile_or_ban(env):
    await env.db.create_staff_role('muter', 'Модератор чата', 45, ['admin.panel', 'mod.mute'])
    await env.db.set_role(8, 'muter')
    env.actor = {'id': 8, 'first_name': 'Модератор'}
    view = await navigate(env, await env.bridge.open(env.actor), 'people')
    tool = next(item for item in view['workspace']['tools'] if item['id'] == 'directory')
    view = await env.bridge.action(env.actor, {'action': tool['action'], 'version': view['version']})
    view = await click(env, view, 'Участник 9')
    labels = {b['label'] for row in view['cards'][0]['buttons'] for b in row}
    assert {'Выдать мут', 'Снять мут'} <= labels
    assert not {'Забанить', 'Разбанить', 'Репутация', 'Установить баланс', 'Списать печеньки'} & labels
    opened = await click(env, view, 'Выдать мут')
    await env.db.set_role(9, 'muter')
    denied = await text(env, opened, '1h флуд')
    assert not denied['form']
    assert not any(m.__api_method__ == 'restrictChatMember' for m in env.telegram.calls)


async def test_workspace_tools_respect_granular_permissions(env):
    await env.db.create_staff_role('reviewer', 'Проверяющий', 50, ['admin.panel', 'applications'])
    await env.db.set_role(8, 'reviewer')
    view = await env.bridge.open({'id': 8})
    sections = {item['id'] for item in view['workspace']['navigation']}
    assert not sections & {'settings', 'shop', 'events'}
    tools = {item['id'] for item in view['workspace']['tools']}
    assert 'applications' in tools
    assert not tools & {'directory', 'roles', 'search', 'payments', 'tickets', 'post', 'commands'}
    assert set(view['workspace']['counts']) == {'applications', 'reports', 'mail'}
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action({'id': 8}, {'action': 'admin:features', 'version': view['version']})


async def test_workspace_feature_toggle_metadata_tracks_persisted_state(env):
    view = await navigate(env, await env.bridge.open(env.actor), 'settings')
    toggle = next(b for c in view['cards'] for row in c['buttons'] for b in row
                  if b.get('kind') == 'toggle' and b['label'] == 'Антифлуд')
    assert toggle['group'] == 'protection' and toggle['description']
    result = await env.bridge.action(env.actor, {'action': toggle['action'], 'version': view['version']})
    updated = next(b for c in result['cards'] for row in c['buttons'] for b in row
                   if b.get('kind') == 'toggle' and b['label'] == 'Антифлуд')
    assert updated['checked'] != toggle['checked']
    assert updated['checked'] == await env.db.feature_enabled('anti_flood')


async def test_all_main_sections_and_system_tools_render_without_telegram_messages(env):
    for label, nested in [('Очередь', ['Анкеты', 'Платежи', 'Тикеты', 'Репорты', 'Почта']),
                          ('Люди', ['Права', 'Профили', 'Инактив']),
                          ('Чат', ['События', 'Автосообщения', 'Функции', 'Стоп-слова']),
                          ('Система', ['Сводка дня', 'Журнал', 'Управление магазином', 'Витрина', 'Команды'])]:
        for target in nested:
            root = await env.bridge.open(env.actor, reset=True)
            view = await click(env, root, label)
            result = await click(env, view, target)
            assert result['cards']
    root = await env.bridge.open(env.actor, reset=True)
    shop = await click(env, root, 'Управление магазином')
    for target in ('Товары', 'Категории', 'Шапка магазина', 'Покупка печенек', 'Предпросмотр'):
        view = await click(env, shop, target)
        assert view['cards']
        shop = await click(env, await env.bridge.open(env.actor, reset=True), 'Управление магазином')
    contest = await click(env, await env.bridge.open(env.actor, reset=True), 'Конкурс')
    assert contest['cards']
    assert not env.telegram.calls  # Opening menus neither posts nor starts another poller.


async def test_profile_edit_shared_with_bot_and_form_and_action_cannot_replay(env):
    view = await click(env, await env.bridge.open(env.actor), 'Люди')
    view = await click(env, view, 'Найти')
    view = await text(env, view, '8')
    view = await click(env, view, 'Участник 8')
    view = await click(env, view, 'Начислить')
    submission = {'form': view['form'], 'version': view['version'], 'text': '15'}
    results = await asyncio.gather(env.bridge.input(env.actor, submission),
                                   env.bridge.input(env.actor, submission), return_exceptions=True)
    assert sum(isinstance(r, dict) for r in results) == 1
    assert any(isinstance(r, web.HTTPConflict) for r in results)
    assert (await env.db.get_user(8))['cookies'] == 15
    transactions = await env.db.list_transactions(8)
    assert len(transactions) == 1 and transactions[0]['amount'] == 15
    assert ACTIVE.get() is None


async def test_publishing_event_with_rsvp_is_once_and_real_side_effects_use_community(env):
    view = await click(env, await env.bridge.open(env.actor), 'Чат')
    view = await click(env, view, 'Сообщение в сообщество')
    view = await click(env, view, 'Мероприятие')
    view = await text(env, view, 'Встреча в Петербурге')
    view = await click(env, view, 'Пропустить')  # media
    view = await click(env, view, 'Пропустить')  # URL buttons
    view = await click(env, view, 'Нет')
    view = await click(env, view, 'Я буду')
    assert not [m for m in env.telegram.calls if getattr(m, 'chat_id', None) == -100123]
    publish = button(view, 'Опубликовать')
    result = await env.bridge.action(env.actor, publish)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, publish)
    posts = [m for m in env.telegram.calls if m.__api_method__ == 'sendMessage' and m.chat_id == -100123]
    assert len(posts) == 1
    event = await env.db.get_studio_event(await env.db.get_bot_state('current_studio_event'))
    assert event and event['rsvp_enabled'] == 1
    assert result['state'] == 'AdminFlow:post_pay_ask'
    await click(env, result, 'Нет, без кнопки')


async def test_queue_approval_is_once_and_notifies_applicant_not_the_admin_ui(env):
    app_id = await env.db.create_application(8, {'name': 'Анна', 'birth_date': '2000-01-01'})
    view = await click(env, await env.bridge.open(env.actor), 'Очередь')
    view = await click(env, view, 'Анкеты')
    assert all('Фото анкеты' not in card['html'] for card in view['cards'])
    approve = button(view, 'Одобрить')
    await env.bridge.action(env.actor, approve)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, approve)
    assert (await env.db.get_application(app_id))['status'] == 'approved'
    assert any(getattr(m, 'chat_id', None) == 8 for m in env.telegram.calls)


async def test_signed_actor_and_current_permissions_bound_every_control_and_input(env):
    for uid, role in ((8, 'member'),):
        await env.db.set_role(uid, role)
        with pytest.raises(web.HTTPForbidden):
            await env.bridge.open({'id': uid, 'first_name': 'Не админ'})
    await env.db.set_role(9, 'moderator')
    moderator = await env.bridge.open({'id': 9, 'first_name': 'Модератор'})
    assert moderator['cards']
    view = await click(env, await env.bridge.open(env.actor), 'Люди')
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, {'action': 'admin:chat:mute', 'version': view['version']})
    await env.db.set_role(9, 'admin')
    actor = {'id': 9, 'first_name': 'Админ'}
    with pytest.raises(web.HTTPConflict):
        await env.bridge.open(actor)
    foreign = button(view, 'Найти')
    other = await env.bridge.open(actor)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(actor, foreign)
    await env.db.execute('UPDATE staff_roles SET permissions_json=? WHERE slug=?',
                         (json.dumps(['admin.panel', 'users.edit']), 'admin'))
    with pytest.raises(web.HTTPConflict):
        await env.bridge.open(actor)
    other = await env.bridge.open(actor)
    other = await env.bridge.action(actor, button(other, 'Управление магазином'))
    other = await env.bridge.action(actor, button(other, 'Создать категорию'))
    assert other['form']
    await env.db.execute('UPDATE staff_roles SET permissions_json=? WHERE slug=?',
                         (json.dumps(['admin.panel']), 'admin'))
    with pytest.raises((web.HTTPConflict, web.HTTPForbidden)):
        await env.bridge.input(actor, {'form': other['form'], 'version': other['version'], 'text': 'Запрещено'})
    assert not any(c['title'] == 'Запрещено' for c in await env.db.list_shop_categories())


async def test_upload_uses_real_file_id_and_own_media_url_without_leaking_credentials(env):
    view = await click(env, await env.bridge.open(env.actor), 'Чат')
    view = await click(env, view, 'Сообщение в сообщество')
    view = await click(env, view, 'Мероприятие')
    view = await text(env, view, 'Собираемся')
    result = await env.bridge.input(env.actor, {'form': view['form'], 'version': view['version'], 'text': ''},
                                    upload=('photo', env.telegram.media))
    state = await env.bridge.context(7)
    assert (await state.get_data())['post_file_id'] == 'telegram-uploaded-photo'
    assert env.telegram.calls[0].__api_method__ == 'sendPhoto'
    assert env.telegram.calls[0].chat_id == 7
    assert 'isolated-fake-key' not in json.dumps(result)
    assert not [m for m in env.telegram.calls if getattr(m, 'chat_id', None) == -100123]


async def test_ticket_history_and_text_reply_recreate_synthetic_message_for_recipient(env):
    ticket_id, _ = await env.db.get_or_create_ticket(8)
    await env.db.add_ticket_message(ticket_id, 8, 'user', 'Помогите с мероприятием')
    view = await click(env, await env.bridge.open(env.actor), 'Очередь')
    view = await click(env, view, 'Тикеты')
    view = await click(env, view, f'№{ticket_id}')
    assert any('Помогите' in c['html'] for c in view['cards'])
    view = await click(env, view, 'Ответить')
    await text(env, view, 'Сейчас разберёмся')
    (reply,) = [m for m in env.telegram.calls if m.__api_method__ == 'sendRichMessage' and m.chat_id == 8]
    assert 'Сейчас разберёмся' in reply.rich_message.model_dump_json()
    assert f'Ответ модератора по тикету №{ticket_id}' in reply.rich_message.model_dump_json()
    count = await env.db.fetchone('SELECT COUNT(*) AS n FROM ticket_messages WHERE ticket_id=?', (ticket_id,))
    assert count['n'] == 2


def test_web_output_cannot_execute_html_and_composer_preserves_telegram_formatting():
    result = safe_html('<b onclick="bad()">Текст</b><img src=x onerror=bad()><a href="javascript:bad()">X</a>', 'HTML')
    assert 'onclick' not in result and '<img' not in result and 'javascript' not in result
    text, entities = compose('🍪 <b>Привет</b> <a href="https://example.test">ссылка</a>', 'html')
    assert text == '🍪 Привет ссылка'
    assert [(e.type, e.offset, e.length) for e in entities] == [('bold', 3, 6), ('text_link', 10, 6)]
    for invalid in ('<script>bad()</script>', '<b>не закрыто', '<a href="javascript:bad()">X</a>'):
        with pytest.raises(ValueError):
            compose(invalid, 'html')


async def test_receipt_approval_and_media_are_actor_bound_and_credit_only_once(env):
    order = await env.db.create_cookie_order(8, 40, 40, 'photo', 'fixture-receipt')
    view = await click(env, await env.bridge.open(env.actor), 'Очередь')
    view = await click(env, view, 'Платежи')
    card = next(c for c in view['cards'] if 'media' in c)
    image = await env.bridge.get_media(env.actor, card['media']['id'])
    assert image.content_type == 'image/jpeg' and image.body
    await env.db.set_role(9, 'admin')
    with pytest.raises(web.HTTPNotFound):
        await env.bridge.get_media({'id': 9, 'first_name': 'Другой админ'}, card['media']['id'])
    approve = button(view, 'Подтвердить')
    await env.bridge.action(env.actor, approve)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, approve)
    assert (await env.db.get_cookie_order(order))['status'] == 'approved'
    assert (await env.db.get_user(8))['cookies'] == 40


async def test_catalog_and_role_creation_use_shared_database(env):
    view = await click(env, await env.bridge.open(env.actor), 'Управление магазином')
    view = await click(env, view, 'Создать категорию')
    view = await text(env, view, 'Подарки тест')
    await text(env, view, 'Описание новой полки')
    assert any(c['title'] == 'Подарки тест' for c in await env.db.list_shop_categories())
    view = await click(env, await env.bridge.open(env.actor, reset=True), 'Люди')
    view = await click(env, view, 'Права')
    view = await click(env, view, 'Создать роль')
    view = await text(env, view, 'Помощник тест')
    assert not any(r['name'] == 'Помощник тест' for r in await env.db.list_staff_roles())
    assert not view['form'] and view['workspace']['prefix_preview']['text'] == 'Помощник тест'
    view = await click(env, view, 'Голубой')
    view = await click(env, view, 'Полицейский')
    assert view['workspace']['prefix_preview']['color'] == 'blue'
    assert view['workspace']['prefix_preview']['emoji'] == '👮'
    view = await click(env, view, 'Сохранить')
    role = next(r for r in await env.db.list_staff_roles() if r['name'] == 'Помощник тест')
    assert role['prefix_color'] == 'blue' and role['prefix_emoji'] == '👮'
    view = await click(env, view, 'Префикс')
    view = await click(env, view, 'Без плашки')
    await click(env, view, 'Сохранить')
    assert (await env.db.get_staff_role(role['slug']))['prefix_color'] == ''


async def test_tester_access_is_configurable_from_admin_panel(env):
    from community_bot.beta_games import dice_access
    from community_bot.miniapp import overview
    from community_bot.staff_chat import open_chat

    class Request(dict):
        app = {"db": env.db, "settings": env.settings, "bot": env.bot}

    request = Request(actor={"id": 8})
    await env.db.set_role(8, "tester")
    await env.db.execute(
        "UPDATE users SET profile_name='Тест', city='Москва', age=25 WHERE user_id=8",
    )
    view = await click(env, await env.bridge.open(env.actor), "Люди")
    view = await click(env, view, "Права")
    view = await click(env, view, "Список ролей")
    view = await click(env, view, "Тестер")

    async def assert_access(dice, chat):
        assert (await dice_access(request)).status == (200 if dice else 403)
        assert json.loads((await open_chat(request)).body)["mode"] == ("staff" if chat else "read")
        data = json.loads((await overview(request)).body)
        assert data["beta_games_available"] is dice
        assert data["staff_chat_available"] is chat
        assert data["admin_available"] is False
        assert not await env.bridge.allowed(8)

    await assert_access(False, False)
    view = await click(env, view, "Dice · закрытая игра")
    await assert_access(True, False)
    view = await click(env, view, "Чат Норы · сообщения и реакции")
    await assert_access(True, True)
    await env.db.initialize()
    await assert_access(True, True)
    view = await click(env, view, "Dice · закрытая игра")
    await assert_access(False, True)
    await click(env, view, "Чат Норы · сообщения и реакции")
    await assert_access(False, False)


async def test_broadcast_copies_web_text_to_real_recipients_once(env):
    view = await click(env, await env.bridge.open(env.actor), 'Чат')
    view = await click(env, view, 'Рассылка')
    payload = {'form': view['form'], 'version': view['version'], 'text': '<b>Тест</b>', 'format': 'html'}
    await env.bridge.input(env.actor, payload)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.input(env.actor, payload)
    messages = [m for m in env.telegram.calls if m.__api_method__ == 'sendRichMessage']
    assert sorted(m.chat_id for m in messages) == [7, 8, 9]
    assert all('"type":"bold","text":"Тест"' in m.rich_message.model_dump_json(exclude_none=True) for m in messages)


async def test_drafts_do_not_use_the_telegram_dialog_state(env):
    from aiogram import Dispatcher
    from aiogram.fsm.storage.memory import MemoryStorage

    original = Dispatcher(storage=MemoryStorage())
    state = original.fsm.get_context(bot=env.bot, chat_id=7, user_id=7)
    await state.set_state('OriginalBot:unchanged')
    view = await click(env, await env.bridge.open(env.actor), 'Люди')
    view = await click(env, view, 'Найти')
    assert view['state'] == 'AdminFlow:user_value'
    assert await state.get_state() == 'OriginalBot:unchanged'
    await env.bridge.open(env.actor, reset=True)
    assert await state.get_state() == 'OriginalBot:unchanged'
    await original.storage.close()


async def test_event_participants_and_payment_journal_are_reachable_in_web(env):
    await env.db.save_studio_event('event-web-test', -100123, 201, 'Тестовая встреча', [], 0, 7)
    await env.db.save_event_offer('event-web-test', -100123, 201, 'Оплатить', 20, 7, title='Тестовая встреча')
    await env.db.add_cookies(8, 100, 'test')
    assert (await env.db.pay_event_offer('event-web-test', 8, 20))[0]
    view = await click(env, await env.bridge.open(env.actor), 'Чат')
    view = await click(env, view, 'События и участники')
    view = await click(env, view, 'Тестовая встреча')
    view = await click(env, view, 'Участники и оплаты')
    assert any('оплачено 20' in c['html'] for c in view['cards'])
    view = await click(env, view, 'Журнал оплат')
    assert any('Журнал оплат' in c['html'] for c in view['cards'])
    assert not any('Действие больше' in n for n in view['notices'])


async def test_close_admin_panel_returns_to_lk_and_cancels_draft(env):
    root = await env.bridge.open(env.actor)
    view = await click(env, root, 'Управление магазином')
    view = await click(env, view, 'Создать категорию')
    assert view['draft']
    # The root toolbar cancels the draft, and the standard close control exits to LK.
    root = await env.bridge.open(env.actor, reset=True)
    closed = await click(env, root, 'Закрыть')
    assert closed['exit'] is True
    assert await (await env.bridge.context(7)).get_state() is None
    assert not env.telegram.calls


async def test_bug_report_details_preserve_text_and_attachment_and_enforce_access(env):
    body = '<b>Это текст сообщения, а не HTML</b> ' + 'ошибка ' * 350 + 'КОНЕЦ СООБЩЕНИЯ'
    report_id = await env.db.create_report(7, 8, -100123, 555, body, 'БАГ · не работает кнопка',
                                           attachment=('photo', 'saved-photo'))
    root = await env.bridge.open(env.actor, reset=True)
    queue = await click(env, root, 'Очередь')
    reports = await click(env, queue, 'Репорты')
    detail = await click(env, reports, f'Открыть #{report_id}')
    rendered = '\n'.join(c['html'] for c in detail['cards'])
    assert 'Баг #' in rendered and 'https://t.me/c/123/555' in rendered
    assert '&lt;b&gt;Это текст' in rendered and rendered.count('ошибка') >= 349 and 'КОНЕЦ СООБЩЕНИЯ' in rendered
    assert any(c.get('media') for c in detail['cards'])
    assert not any(c.__api_method__ == 'sendPhoto' for c in env.telegram.calls)
    reviewed = await click(env, detail, '✅')
    assert await env.db.list_pending_reports() == []
    assert 'Очередь пуста' in '\n'.join(c['html'] for c in reviewed['cards'])


async def test_event_edit_date_and_delete_work_through_existing_admin_forms_and_permissions(env):
    await env.db.save_studio_event('event-manage', -100123, 201, 'Старая встреча', [], 0, 7,
                                  description='Описание встречи')
    view = await click(env, await env.bridge.open(env.actor), 'Чат')
    view = await click(env, view, 'События и участники')
    view = await click(env, view, 'Старая встреча')
    view = await click(env, view, 'Название')
    view = await text(env, view, 'Новая встреча')
    assert (await env.db.get_studio_event('event-manage'))['title'] == 'Новая встреча'
    view = await click(env, view, 'Дата и время')
    view = await text(env, view, '27.10.2026 20:00')
    assert (await env.db.get_studio_event('event-manage'))['starts_at'] == '2026-10-27T17:00:00+00:00'
    view = await click(env, view, 'Удалить мероприятие')
    confirm = button(view, 'Да, удалить')
    await env.bridge.action(env.actor, confirm)
    with pytest.raises(web.HTTPConflict):
        await env.bridge.action(env.actor, confirm)
    assert (await env.db.get_studio_event('event-manage'))['status'] == 'cancelled'
    edits = [c for c in env.telegram.calls if c.__api_method__ == 'editMessageText' and c.chat_id == -100123]
    assert edits and any('Мероприятие отменено' in (c.text or '') for c in edits)


async def test_event_full_lifecycle_from_chat_delete_create_publish_disable_enable_and_delete(env):
    await env.db.save_studio_event('old-event', -100123, 201, 'Удаляемое событие', [], 0, 7)
    await env.db.set_bot_state('current_studio_event', 'old-event')
    view = await click(env, await env.bridge.open(env.actor), 'Чат')
    view = await click(env, view, 'События и участники')
    view = await click(env, view, 'Удаляемое событие')
    view = await click(env, view, 'Удалить мероприятие')
    view = await click(env, view, 'Да, удалить')
    assert not any('Удаляемое событие' in b['text'] for c in view['cards'] for row in c['buttons'] for b in row)
    view = await click(env, view, 'Добавить мероприятие')
    assert view['state'] == 'AdminFlow:post_body'
    view = await text(env, view, 'Новая встреча\nИгры и разговоры')
    view = await click(env, view, 'Пропустить')
    view = await click(env, view, 'Пропустить')
    view = await click(env, view, 'Нет')
    view = await click(env, view, 'Я буду')
    assert not [c for c in env.telegram.calls if c.__api_method__ == 'sendMessage' and c.chat_id == -100123]
    view = await click(env, view, 'Опубликовать')
    await click(env, view, 'Нет, без кнопки')
    eid = await env.db.get_bot_state('current_studio_event')
    assert eid != 'old-event'
    view = await click(env, await env.bridge.open(env.actor, reset=True), 'Чат')
    view = await click(env, view, 'События и участники')
    view = await click(env, view, 'Новая встреча')
    view = await click(env, view, 'Выключить мероприятие')
    assert (await env.db.get_studio_event(eid))['status'] == 'disabled'
    from community_bot.event_access import current_event

    assert await current_event(env.db) is None
    assert not (await env.db.add_rsvp(eid, 8, 0, kind='rsvp'))[0]
    view = await click(env, view, 'Включить мероприятие')
    assert (await current_event(env.db))['event_id'] == eid
    assert (await env.db.add_rsvp(eid, 8, 0, kind='rsvp'))[0]
    view = await click(env, view, 'Выключить мероприятие')
    view = await click(env, view, 'Удалить мероприятие')
    view = await click(env, view, 'Да, удалить')
    assert (await env.db.get_studio_event(eid))['status'] == 'cancelled'
    assert not any('Новая встреча' in b['text'] for c in view['cards'] for row in c['buttons'] for b in row)
    assert any('Добавить мероприятие' in b['text'] for c in view['cards'] for row in c['buttons'] for b in row)
    assert await env.db.get_event_rsvp(eid, 8)


async def test_abstract_event_system_setting_is_removed_and_stale_button_redirects(env):
    view = await click(env, await env.bridge.open(env.actor), 'Система')
    assert not any('Название мероприятия' in b['text'] for c in view['cards'] for row in c['buttons'] for b in row)


async def test_seasonal_raffle_management_is_reachable_from_contest_panel(env):
    root = await env.bridge.open(env.actor)
    contest = await click(env, root, 'Конкурс')
    seasonal = await click(env, contest, 'Розовый Хранитель')
    assert 'физической игрушки' in ''.join(c['html'] for c in seasonal['cards'])
    members = await click(env, seasonal, 'Участники')
    assert 'Пока нет заявок' in ''.join(c['html'] for c in members['cards'])
    assert not env.telegram.calls


@pytest.mark.parametrize('label,field', [('Очистить имя', 'profile_name'), ('Очистить описание', 'profile_bio')])
async def test_clear_profile_field_requires_confirmation_and_no_repeat_bonus(env, label, field):
    from community_bot.profile_fill import profile_fill_percent

    await env.db.execute("UPDATE users SET profile_name='Имя',birth_date='2000-01-01',city='Москва',"
                         "profile_bio='Описание',avatar_file_id='avatar',reputation=95 WHERE user_id=8")
    await env.db.reward_complete_profile(8)
    before = await env.db.get_user(8)
    view = await click(env, await env.bridge.open(env.actor), 'Люди')
    view = await click(env, view, 'Найти')
    view = await text(env, view, '8')
    # Search exposes the participant card as a capability, not an arbitrary callback.
    view = await click(env, view, 'Имя')
    view = await click(env, view, label)
    view = await text(env, view, 'нет')
    assert (await env.db.get_user(8))[field] == before[field]
    await text(env, view, 'ОЧИСТИТЬ')
    after = await env.db.get_user(8)
    assert after[field] == '' and profile_fill_percent(after) == 75
    assert after['cookies'] == before['cookies'] and after['reputation'] == before['reputation']
    await env.db.update_profile(8, field, before[field])
    assert profile_fill_percent(await env.db.get_user(8)) == 100
    assert (await env.db.get_user(8))['cookies'] == before['cookies']



async def audit_view(env, view, *, query='', category='all', before=None):
    return await env.bridge.audit_view(env.actor, {
        'version': view['version'], 'query': query, 'category': category, 'before': before,
    })


async def audit_click(env, view, action):
    return await env.bridge.action(env.actor, {'action': action, 'version': view['version']})


async def test_audit_search_paginates_legacy_rows_and_distinguishes_user_ids_from_object_ids(env):
    await env.db.update_profile(8, 'profile_name', 'Алёна')
    await env.db.execute("UPDATE users SET username='alena' WHERE user_id=8")
    legacy_id = await env.db.execute(
        'INSERT INTO admin_audit_log(actor_id,action,target,details,created_at) VALUES (?,?,?,?,?)',
        (7, 'mute', '8', '1 час', '2026-11-29T10:00:00+00:00'),
    )
    for index in range(31):
        await env.db.log_admin_action(7, 'event_edit', '8', f'Изменение {index}')
    view = await navigate(env, await env.bridge.open(env.actor), 'audit')
    page = view['workspace']['audit']
    assert len(page['entries']) == 30 and page['next']
    entry = page['entries'][0]
    assert entry['target'] is None and entry['target_label'] == '8'
    assert entry['actor']['role'] == 'Владелец'
    stale = entry['actor']['action']
    older = await audit_view(env, view, before=page['next'])
    assert legacy_id in {entry['id'] for entry in older['workspace']['audit']['entries']}
    with pytest.raises(web.HTTPConflict):
        await audit_click(env, older, stale)
    for query in ('АЛЁНА', '@alena', 'мут'):
        older = await audit_view(env, older, query=query, category='moderation')
        entry = next(item for item in older['workspace']['audit']['entries'] if item['id'] == legacy_id)
        assert entry['id'] == legacy_id and entry['status'] == 'red'
        assert entry['target']['name'] == 'Алёна' and entry['target']['username'] == 'alena'
    assert not env.telegram.calls


async def test_audit_moderation_uses_live_status_and_returns_to_same_person(env):
    await env.db.log_admin_action(7, 'warn', '8', reason='проверка')
    view = await navigate(env, await env.bridge.open(env.actor), 'audit')
    view = await audit_view(env, view, category='moderation')
    target = view['workspace']['audit']['entries'][0]['target']
    view = await audit_click(env, view, target['action'])

    async def moderate(view, operation, value, **extra):
        person = view['workspace']['audit']['person']
        action = next(item['action'] for item in person['actions'] if item['kind'] == operation)
        form = await audit_click(env, view, action)
        assert form['workspace']['audit']['person']['id'] == 8
        assert form['workspace']['form_kind'] == operation
        return await text(env, form, value, **extra)

    assert view['workspace']['audit']['person']['status'] == 'member'
    view = await moderate(view, 'mute', '1h флуд')
    assert view['workspace']['audit']['person']['status'] == 'muted'
    assert view['workspace']['audit']['entries'][0]['reason'] == 'флуд'
    view = await moderate(view, 'unmute', 'исправлено')
    view = await moderate(view, 'ban', '7d повтор', confirmed=True)
    assert view['workspace']['audit']['person']['status'] == 'banned'
    assert [item['kind'] for item in view['workspace']['audit']['person']['actions']] == ['unban']
    view = await moderate(view, 'unban', 'пересмотрено')
    assert view['workspace']['audit']['person']['status'] == 'left'
    env.telegram.members[8] = SimpleNamespace(status='member')
    view = await env.bridge.open(env.actor)
    view = await moderate(view, 'kick', 'реклама')
    journal = view['workspace']['audit']
    assert journal['category'] == 'moderation' and journal['person']['status'] == 'left'
    assert [entry['action'] for entry in journal['entries'][:6]] == ['kick', 'unban', 'ban', 'unmute', 'mute', 'warn']
    assert not env.db.ban_is_active(await env.db.ban_reset_state(8))


async def test_journal_permission_does_not_grant_moderation_and_rsvp_returns_inline(env):
    await env.db.create_staff_role('audit_only', 'Аудитор', 45, ['admin.panel', 'audit'])
    await env.db.execute("UPDATE users SET role='audit_only' WHERE user_id=9")
    await env.db.log_admin_action(7, 'warn', '8', reason='флуд')
    auditor = SimpleNamespace(bridge=env.bridge, actor={'id': 9, 'first_name': 'Аудитор'})
    view = await navigate(auditor, await env.bridge.open(auditor.actor), 'audit')
    view = await audit_click(auditor, view, view['workspace']['audit']['entries'][0]['target']['action'])
    assert not view['workspace']['audit']['person']['actions']
    assert not env.telegram.calls
    await env.db.create_staff_role('no_audit', 'Помощник', 45, ['admin.panel'])
    await env.db.execute("UPDATE users SET role='no_audit' WHERE user_id=8")
    helper = SimpleNamespace(bridge=env.bridge, actor={'id': 8, 'first_name': 'Помощник'})
    home = await env.bridge.open(helper.actor)
    assert 'audit' not in {item['id'] for item in home['workspace']['navigation']}
    with pytest.raises(web.HTTPForbidden):
        await audit_view(helper, home)

    view = await navigate(env, await env.bridge.open(env.actor), 'system')
    assert view['workspace']['rsvp_stake']['value'] == '0'
    form = await audit_click(env, view, view['workspace']['rsvp_stake']['action'])
    view = await text(env, form, '12')
    assert view['workspace']['screen'] == 'admin:system'
    assert view['workspace']['rsvp_stake']['value'] == '12'
    assert (await env.db.recent_admin_actions(1))[0]['action'] == 'rsvp_stake'


async def test_wallet_view_endpoint_checks_granular_access_and_redacts_details(env):
    from aiohttp.test_utils import TestClient, TestServer

    from community_bot.admin_web import wallet_view
    from community_bot.miniapp import protection
    from community_bot.permissions import PERM_ADMIN_PANEL, PERM_USERS_COOKIES, PERM_USERS_WALLET_VIEW
    from tests.test_chess_open import auth

    env.settings.bot_token = 'test-token'
    for uid, role in ((8, 'admin'), (9, 'moderator'), (10, 'member'), (11, 'member'), (12, 'member')):
        await env.db.ensure_user(uid, telegram_name=f'Тест {uid}')
        await env.db.set_role(uid, role)
    for uid in (7, 8, 9, 10, 11, 12):
        await env.db.update_profile(uid, 'profile_name', f'Тест {uid}')
        await env.db.update_profile(uid, 'birth_date', '2000-01-01')
    await env.db.create_staff_role('wallet_read_fixture', 'Наблюдатель', 39, [PERM_ADMIN_PANEL, PERM_USERS_WALLET_VIEW])
    await env.db.set_role(11, 'wallet_read_fixture')
    await env.db.create_staff_role('wallet_write_fixture', 'Кассир', 39, [PERM_ADMIN_PANEL, PERM_USERS_COOKIES])
    await env.db.set_role(12, 'wallet_write_fixture')

    for _ in range(22):
        await env.db.add_cookies(10, 17, 'transfer', 'from:87654321')
    await env.db.execute('UPDATE users SET cookie_debt=29 WHERE user_id=10')
    await env.db.execute('UPDATE users SET profile_private=1 WHERE user_id=10')

    app = web.Application(middlewares=[protection])
    app['settings'], app['db'], app['admin_bridge'] = env.settings, env.db, env.bridge
    app.router.add_get(r'/api/admin/wallet/{user_id:[1-9][0-9]{0,17}}', wallet_view)
    async with TestClient(TestServer(app)) as client:
        url = '/api/admin/wallet/10'
        assert (await client.get(url)).status == 401
        for uid in (9, 10, 12):
            assert (await client.get(url, headers=auth(uid))).status == 403
        assert (await client.get('/api/admin/wallet/7', headers=auth(8))).status == 403
        assert (await client.get('/api/admin/wallet/8', headers=auth(7))).status == 200
        assert (await client.get(url, headers=auth(11))).status == 200
        response = await client.get(url, headers=auth(8))
        assert response.status == 200 and response.headers['Cache-Control'] == 'no-store'
        wallet = await response.json()
        assert wallet['balance'] == 374 and wallet['debt'] == 29
        assert len(wallet['items']) == 20
        assert all(item['amount'] == 17 and item['label'] == 'Перевод получен' for item in wallet['items'])
        assert '87654321' not in json.dumps(wallet) and 'from:' not in json.dumps(wallet)
        next_url = url + '?before=' + wallet['next_before']
        page = await (await client.get(next_url, headers=auth(8))).json()
        assert len(page['items']) == 2 and page['next_before'] is None
        assert (await client.get(url + '?before=-1', headers=auth(8))).status == 400
        assert (await client.post(url, json={'amount': 100}, headers=auth(8))).status == 405
        await env.db.set_role(8, 'moderator')
        assert (await client.get(next_url, headers=auth(8))).status == 403

    assert (await env.db.get_user(10))['cookies'] == 374
    assert len(await env.db.list_transactions(10, 100)) == 22
    audit = await env.db.fetchall(
        'SELECT actor_id,target,details FROM admin_audit_log WHERE action=?', ('user_wallet_view',),
    )
    assert {row['actor_id'] for row in audit} == {7, 8, 11}
    assert all(not row['details'] for row in audit)
    assert not env.telegram.calls


async def test_wallet_history_explains_transfers_tournament_and_top_up(env):
    from community_bot.economy import describe_transactions

    await env.db.ensure_user(8, telegram_name="Даня")
    await env.db.ensure_user(9, telegram_name="Саша")
    await env.db.add_cookies(8, 1200, "admin", "by:9")
    await env.db.add_cookies(8, -1000, "poker_entry", "2026-12-26")
    await env.db.add_cookies(8, -150, "transfer", "to:9")
    await env.db.add_cookies(8, 135, "transfer", "from:9")
    await env.db.add_cookies(8, 8, "admin_set", "by:9")
    order_id = await env.db.create_cookie_order(8, 100, 25, "photo", "private-receipt")
    await env.db.review_cookie_order(order_id, 9, True)

    items = await describe_transactions(env.db, await env.db.list_transactions(8), staff=True)
    assert [item["source"] for item in items] == [
        "СБП · подтвердил: Саша", "Администратор: Саша", "От кого: Саша",
        "Кому: Саша", "Турнир Норы по покеру", "Администратор: Саша",
    ]
    assert items[-2]["label"] == "Взнос за турнир по покеру · 26.12.2026"
    assert "private-receipt" not in repr(items)


@pytest.mark.asyncio
async def test_wallet_view_permission_reaches_member_card_without_granting_edit(env):
    from community_bot.permissions import PERM_ADMIN_PANEL, PERM_USERS_WALLET_VIEW

    await env.db.set_role(8, 'moderator')
    await env.db.create_staff_role('wallet_read_fixture', 'Наблюдатель', 39, [PERM_ADMIN_PANEL, PERM_USERS_WALLET_VIEW])
    await env.db.ensure_user(10, telegram_name='Проверяющий')
    await env.db.set_role(10, 'wallet_read_fixture')

    for uid, expected in ((7, True), (8, False), (10, True)):
        actor = {'id': uid, 'first_name': 'Тест'}
        root = await env.bridge.open(actor)
        people = next(item for item in root['workspace']['navigation'] if item['id'] == 'people')
        view = await env.bridge.action(actor, {'action': people['action'], 'version': root['version']})
        tool = next(item for item in view['workspace']['tools'] if item['id'] == 'directory')
        view = await env.bridge.action(actor, {'action': tool['action'], 'version': view['version']})
        view = await env.bridge.action(actor, button(view, 'Участник 9'))
        card = view['cards'][0]
        assert bool(card['member'].get('wallet_view')) is expected
        assert ('cookies' in card['member']) is expected
        assert ('Баланс:' in card['html']) is expected
        edits = [b for row in card['buttons'] for b in row if b['group'] == 'wallet']
        assert bool(edits) is (uid == 7)

async def test_wallet_view_is_a_separate_toggle_in_role_editor(env):
    view = await click(env, await env.bridge.open(env.actor), 'Люди')
    for label in ('Права', 'Список ролей', 'Тестер'):
        view = await click(env, view, label)
    view = await click(env, view, 'Просмотр кошельков')
    permissions = (await env.db.get_staff_role('tester'))['permissions']
    assert 'users.wallet.view' in permissions and 'users.cookies' not in permissions
    await click(env, view, 'Просмотр кошельков')
    assert 'users.wallet.view' not in (await env.db.get_staff_role('tester'))['permissions']
