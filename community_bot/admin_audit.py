"""Structured journal data for the admin Mini App."""
from __future__ import annotations

from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramAPIError

from community_bot.audit import PUNITIVE_ACTIONS, REVERSAL_ACTIONS, action_label, classify_status, person_label
from community_bot.helpers import can_manage_user, effective_role, role_title
from community_bot.keyboards import FEATURE_LABELS

MODERATION = PUNITIVE_ACTIONS | REVERSAL_ACTIONS | {
    'chat_mute', 'chat_unmute', 'delete_message', 'purge', 'botsweep',
}
PERSON_TARGETS = (PUNITIVE_ACTIONS | REVERSAL_ACTIONS) - {'unmute_all'} | {
    'delete_message', 'give_cookies', 'set_cookies', 'role', 'set_status',
    'application_approved', 'application_rejected', 'payment_approved', 'payment_rejected',
}
PAGE_SIZE = 30


async def read_page(db, settings, *, query='', category='all', before=None):
    # The same table also stores non-person targets, such as event and role identifiers.
    target_actions = sorted(PERSON_TARGETS)
    marks = ','.join('?' for _ in target_actions)
    target_is_person = f"(a.action IN ({marks}) OR substr(a.action, 1, 5) = 'user_')"
    filters = []
    params = list(target_actions)
    if category != 'all':
        moderation = sorted(MODERATION)
        marks = ','.join('?' for _ in moderation)
        operator = 'IN' if category == 'moderation' else 'NOT IN'
        filters.append(f'a.action {operator} ({marks})')
        params.extend(moderation)
    if before is not None:
        filters.append('a.id < ?')
        params.append(before)
    if query:
        filters.append("""instr(fold_search(a.actor_id, a.actor_name, ua.profile_name, ua.telegram_name,
            ua.username, a.target, a.target_name, ut.profile_name, ut.telegram_name, ut.username,
            a.reason, a.details, audit_label(a.action), feature_label(a.target)), ?) > 0""")
        params.append(query.removeprefix('@').casefold())
    where = 'WHERE ' + ' AND '.join(filters) if filters else ''
    async with db.connect() as conn:
        if query:
            await conn.create_function('audit_label', 1, action_label, deterministic=True)
            await conn.create_function('feature_label', 1, FEATURE_LABELS.get, deterministic=True)
            await conn.create_function('fold_search', -1, lambda *parts: ' '.join(
                str(part) for part in parts if part is not None
            ).casefold(), deterministic=True)
        cursor = await conn.execute(f"""
            SELECT a.*, ua.user_id AS known_actor, ut.user_id AS known_target,
                   ua.profile_name AS actor_profile, ut.profile_name AS target_profile,
                   ua.telegram_name AS actor_telegram, ut.telegram_name AS target_telegram,
                   ua.username AS actor_username, ut.username AS target_username,
                   ua.role AS actor_role, ut.role AS target_role
            FROM admin_audit_log a
            LEFT JOIN users ua ON ua.user_id = a.actor_id
            LEFT JOIN users ut ON {target_is_person}
                AND ut.user_id = CAST(a.target AS INTEGER) AND CAST(ut.user_id AS TEXT) = a.target
            {where}
            ORDER BY a.id DESC LIMIT ?
        """, (*params, PAGE_SIZE + 1))
        rows = [dict(row) for row in await cursor.fetchall()]

    labels = {}

    async def identity(uid, name, username, stored_role, known):
        if uid == 0:
            return {'name': name or 'Система', 'role': 'Система'}
        role = 'owner' if settings.is_owner(uid) else stored_role
        if uid in settings.moderator_ids and role in {'member', None}:
            role = 'moderator'
        if role and role not in labels:
            labels[role] = await role_title(db, role)
        return {'id': uid, 'name': name or username or str(uid), 'username': username,
                'role': labels.get(role, 'Роль неизвестна'), 'known': known}

    items = []
    for row in rows[:PAGE_SIZE]:
        action = row['action']
        target_text = row['target'] or ''
        target_id = None
        if (action in PERSON_TARGETS or action.startswith('user_')) and target_text.isascii():
            if target_text.isdecimal() and 0 < len(target_text) <= 18 and int(target_text) > 0:
                target_id = int(target_text)
        actor_id = row['actor_id']
        actor = await identity(actor_id, row['actor_profile'] or row['actor_name'] or row['actor_telegram'],
                               row['actor_username'], row['actor_role'], row['known_actor'] is not None)
        target = None
        if target_id:
            target = await identity(target_id, row['target_profile'] or row['target_name'] or row['target_telegram'],
                                    row['target_username'], row['target_role'], row['known_target'] is not None)
        reason, details = (row[key] or '' for key in ('reason', 'details'))
        target_label = '' if target else target_text
        if action == 'feature_toggle':
            target_label = FEATURE_LABELS.get(target_text, target_text)
            details = {'enabled:1': 'Включено', 'enabled:0': 'Выключено'}.get(details, details)
        items.append({
            'id': row['id'], 'created_at': row['created_at'], 'actor': actor, 'target': target,
            'target_label': target_label,
            'action': action, 'label': action_label(action),
            'reason': reason, 'details': details,
            'status': row['status'] or classify_status(
                action, reason=reason, details=details, target=target_text, target_name=row['target_name'] or '',
            ),
            'moderation': action in MODERATION,
        })
    return {'entries': items, 'next': items[-1]['id'] if len(rows) > PAGE_SIZE else None,
            'before': before, 'query': query, 'category': category}


async def selected_person(db, settings, bot, actor_id, target_id, can_moderate):
    target = await db.get_user(target_id)
    role = await effective_role(db, settings, target_id) if target or settings.is_owner(target_id) else None
    person = {'id': target_id, 'name': person_label(target, str(target_id)),
              'username': (target or {}).get('username'), 'known': bool(target),
              'role': await role_title(db, role) if role else 'Роль неизвестна',
              'status': None, 'until': None, 'actions': []}
    if (not target or not can_moderate or not settings.community_chat_id or actor_id == target_id
            or settings.is_owner(target_id) or not await can_manage_user(db, settings, actor_id, target_id)):
        return person
    try:
        member = await bot.get_chat_member(settings.community_chat_id, target_id)
    except TelegramAPIError:
        person['status'] = 'unknown'
        return person
    if member.status in {ChatMemberStatus.CREATOR, ChatMemberStatus.ADMINISTRATOR}:
        person['status'] = 'protected'
        return person
    ban = await db.ban_reset_state(target_id)
    if member.status == ChatMemberStatus.KICKED or db.ban_is_active(ban):
        person.update(status='banned', until=ban.get('until'), actions=['unban'])
    elif member.status == ChatMemberStatus.RESTRICTED and not member.can_send_messages:
        actions = ['unmute', 'ban', 'kick'] if getattr(member, 'is_member', True) else ['unmute', 'ban']
        person.update(status='muted', actions=actions)
    elif member.status == ChatMemberStatus.LEFT or not getattr(member, 'is_member', True):
        person.update(status='left', actions=['ban'])
    else:
        person.update(status='member', actions=['mute', 'ban', 'kick'])
    until = getattr(member, 'until_date', None)
    if person['status'] in {'muted', 'banned'} and not person['until'] and until:
        person['until'] = until.timestamp() or None
    return person
