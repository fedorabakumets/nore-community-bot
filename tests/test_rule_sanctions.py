import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramBadRequest, TelegramServerError
from aiogram.methods import RestrictChatMember
from aiogram.types import ChatMemberRestricted, User

from community_bot import rule_sanctions as rules
from community_bot.aliases import command_or_alias
from community_bot.database import Database
from community_bot.routers import group
from community_bot.routers.group import punish_by_rule, void_rule_case
from community_bot.routers.nora import _rules_html_chapters

GROUP = -100123456789
NOW = 1800000000


def case(audit_id, *, warned=(), banned=(), days=0, age=0, voided=False):
    return rules.Case(audit_id, NOW - 86400 * age, (), days, warned, banned, voided)


def test_first_second_third_offense_uses_shared_codes_and_active_history():
    assert rules.decide(("2.1.1", "2.1.2"), False, [], NOW) == rules.Decision(rules.WARN, warned=("2.1.1",))
    first = case(1, warned=("2.1.1",), age=6)
    second = case(2, warned=("2.1.1",), age=1)
    assert rules.decide(("2.1.3",), False, [first], NOW).sanction == rules.MUTE
    assert rules.decide(("2.1.2",), False, [first, second], NOW).sanction == rules.BAN_6
    expired = case(1, warned=("2.1.1",), age=12)
    voided = case(2, warned=("2.1.1",), voided=True)
    assert rules.decide(("2.1.3",), False, [expired, voided], NOW).sanction == rules.WARN


@pytest.mark.parametrize(("code", "family", "days", "next_sanction"), [
    ("2.1.5", "2.1.5", 30, rules.FOREVER),
    ("2.2.2.Б", "2.2.2", 0, rules.WARN),
    ("2.3.4", "2.3.1", 6, rules.MUTE),
    ("2.4.4", "2.4.4", 2, rules.FOREVER),
    ("2.5.3", "2.5.1", 6, rules.FOREVER),
])
def test_previous_ban_changes_only_its_own_rule(code, family, days, next_sanction):
    codes, private = rules.parse_codes([code])
    previously_banned = case(1, banned=(family,), days=days, age=60)
    assert rules.decide(codes, private, [previously_banned], NOW).sanction == next_sanction


def test_strongest_sanction_dm_exception_and_general_recidivism():
    decision = rules.decide(("2.1.1", "2.4.5", "2.1.5"), False, [], NOW)
    assert decision == rules.Decision(rules.FOREVER, banned=("2.4.5", "2.1.5"))
    assert rules.decide(("2.3.2",), True, [], NOW).sanction == rules.WARN
    assert rules.decide(("2.1.1", "2.2.1", "2.3.2"), False, [], NOW).sanction == rules.Sanction("ban", 3)

    older_ban = case(1, banned=("2.1.5",), days=30, age=45)
    first = case(2, warned=("2.1.1",), age=7)
    second = case(3, warned=("2.3.1",), age=1)
    assert rules.decide(("2.2.1",), False, [first, second], NOW).sanction == rules.BAN_2
    repeat = rules.decide(("2.2.1",), False, [older_ban, first, second], NOW)
    assert repeat == rules.Decision(rules.Sanction("ban", 32), banned=("2.6",))
    special_repeat = rules.decide(("2.1.2", "2.2.1"), False, [first, second], NOW)
    assert special_repeat.sanction == rules.Sanction("mute", 1, 2)
    later_ban = case(4, banned=("2.6",), days=32)
    assert rules.decide(("2.2.1",), False, [first, second, later_ban], NOW).sanction == rules.WARN


def test_executable_codes_are_published_and_invalid_input_rejected():
    text = "\n".join(_rules_html_chapters())
    for code in rules.BY_CODE:
        assert code in text
    assert "2.6" in text and "12 суток" in text
    assert rules.parse_codes(["2.3.1,", "2.3.1;", "2.2.2.А.", "ЛС"]) == (("2.3.1", "2.2.2.а"), True)
    for args in ([], ["2.1.1", "2.6"], ["3.3"], ["2.1.1", "лс"]):
        with pytest.raises(ValueError):
            rules.parse_codes(args)


@pytest.fixture
async def env(tmp_path):
    db = Database(tmp_path / "rules.db")
    await db.initialize()
    for uid, role, username in ((7, "member", "member7"), (8, "member", "member8"),
                                (20, "admin", "admin20"), (21, "moderator", "moderator21")):
        await db.ensure_user(uid, telegram_name=f"Тест {uid}", username=username)
        await db.set_role(uid, role)
    settings = SimpleNamespace(community_chat_id=GROUP, moderator_ids=(), is_owner=lambda uid: uid == 22)
    bot = SimpleNamespace(
        id=99, get_chat_member=AsyncMock(return_value=SimpleNamespace(status=ChatMemberStatus.MEMBER)),
        restrict_chat_member=AsyncMock(return_value=True), ban_chat_member=AsyncMock(return_value=True),
        send_message=AsyncMock(return_value=True),
    )
    return db, settings, bot


def command(text, *, actor=20, target=7, source=501, chat_type="supergroup", message_id=201):
    reply = None
    if target is not None:
        reply = SimpleNamespace(
            message_id=source, sender_chat=None,
            from_user=User(id=target, is_bot=False, first_name="Участник", username=f"member{target}"),
        )
    return SimpleNamespace(
        message_id=message_id, text=text, caption=None, reply_to_message=reply, sender_chat=None,
        chat=SimpleNamespace(type=chat_type, id=actor if chat_type == "private" else GROUP),
        from_user=User(id=actor, is_bot=False, first_name="Модератор"), answer=AsyncMock(), reply=AsyncMock(),
    )


@pytest.mark.asyncio
async def test_group_command_deduplicates_evidence_and_escalates_without_account_reset(env):
    db, settings, bot = env
    await db.add_cookies(7, 40, "test")
    manual_warnings = (await db.get_user(7))["warnings"]
    one = command("Нора нарушение 2.1.1", actor=21)
    same_source = command("Нора нарушение 2.1.2", message_id=202)
    assert await command_or_alias("punish")(one)
    await asyncio.gather(punish_by_rule(one, db, settings, bot), punish_by_rule(same_source, db, settings, bot))
    assert bot.send_message.await_count == 1
    assert len(await rules.case_history(db, 7)) == 1

    await punish_by_rule(command("Нора нарушение 2.1.2", source=502), db, settings, bot)
    bot.restrict_chat_member.assert_awaited_once()
    before = datetime.now(UTC)
    await punish_by_rule(command("Нора нарушение 2.1.1", actor=21, source=503), db, settings, bot)
    bot.ban_chat_member.assert_not_awaited()
    await punish_by_rule(command("Нора нарушение 2.1.1", source=503), db, settings, bot)
    assert bot.ban_chat_member.await_args.args == (GROUP, 7)
    assert before + timedelta(days=6) <= bot.ban_chat_member.await_args.kwargs["until_date"]
    assert (await db.get_user(7))["cookies"] == 40
    assert (await db.get_user(7))["warnings"] == manual_warnings
    entries = await db.fetchall(
        "SELECT action, reason, details FROM admin_audit_log WHERE action GLOB 'rule_*' ORDER BY id",
    )
    assert [row["action"] for row in entries] == ["rule_warn", "rule_mute", "rule_ban"]
    assert entries[-1]["reason"] == "Пункты 2.1.1"
    assert f"|src:{GROUP}:503" in entries[-1]["details"]


@pytest.mark.asyncio
async def test_private_evidence_and_appeal(env):
    db, settings, bot = env
    first = command("/punish @member7 2.3.1 лс", target=None, chat_type="private")
    assert await command_or_alias("punish")(first)
    await punish_by_rule(first, db, settings, bot)
    bot.restrict_chat_member.assert_not_awaited()
    record = next(iter((await rules.case_history(db, 7)).values()))
    reversal = command(f"Нора отменить нарушение {record.audit_id} пересмотр", target=None)
    assert await command_or_alias("rulevoid")(reversal)
    await void_rule_case(reversal, db, settings)
    await void_rule_case(reversal, db, settings)
    assert next(iter((await rules.case_history(db, 7)).values())).voided
    assert (await db.fetchone("SELECT COUNT(*) AS n FROM admin_audit_log WHERE action='rule_void'"))["n"] == 1


@pytest.mark.asyncio
async def test_permission_boundaries_and_failed_telegram_apply(env):
    db, settings, bot = env
    await punish_by_rule(command("Нора нарушение 2.1.4", actor=8), db, settings, bot)
    await punish_by_rule(command("Нора нарушение 2.1.4", actor=22, target=22), db, settings, bot)
    await punish_by_rule(command("Нора нарушение 2.1.4", actor=21, target=20), db, settings, bot)
    bot.get_chat_member.assert_not_awaited()

    bot.get_chat_member.return_value = SimpleNamespace(status=ChatMemberStatus.ADMINISTRATOR)
    await punish_by_rule(command("Нора нарушение 2.1.4"), db, settings, bot)
    bot.restrict_chat_member.assert_not_awaited()

    bot.get_chat_member.return_value = SimpleNamespace(status=ChatMemberStatus.MEMBER)
    method = RestrictChatMember(chat_id=GROUP, user_id=7, permissions={})
    bot.restrict_chat_member.side_effect = TelegramBadRequest(method, "rejected")
    await punish_by_rule(command("Нора нарушение 2.1.4"), db, settings, bot)
    assert not await rules.case_history(db, 7)
    assert await db.fetchone("SELECT 1 FROM admin_audit_log WHERE action='rule_failed'")

    bot.restrict_chat_member.side_effect = TelegramServerError(method, "unknown")
    await punish_by_rule(command("Нора нарушение 2.1.4"), db, settings, bot)
    pending = await db.fetchone("SELECT id FROM admin_audit_log WHERE action='rule_pending'")
    await punish_by_rule(command("Нора нарушение 2.1.4", source=502), db, settings, bot)
    assert bot.restrict_chat_member.await_count == 2
    await void_rule_case(command(f"Нора отменить нарушение {pending['id']} статус проверен"), db, settings)
    bot.restrict_chat_member.side_effect = None
    await punish_by_rule(command("Нора нарушение 2.1.4"), db, settings, bot)
    assert len(await rules.case_history(db, 7)) == 1


@pytest.mark.asyncio
async def test_rule_mute_preserves_longer_telegram_restriction(env):
    db, settings, bot = env
    bot.get_chat_member.return_value = ChatMemberRestricted(
        user=User(id=7, is_bot=False, first_name="Участник"),
        is_member=True, until_date=datetime.now(UTC) + timedelta(days=3),
        **{field: False for field in ChatMemberRestricted.model_fields if field.startswith("can_")},
    )
    await punish_by_rule(command("Нора нарушение 2.1.4"), db, settings, bot)
    bot.restrict_chat_member.assert_not_awaited()
    assert len(await rules.case_history(db, 7)) == 1


async def test_manual_ban_routes_before_general_commands():
    from community_bot.routers.group import ban_member, moderation_router, unban_member

    handlers = [handler.callback for handler in moderation_router.message.handlers]
    assert ban_member in handlers
    assert unban_member in handlers


async def test_manual_ban_restoration_is_once_and_preserves_other_settings(tmp_path):
    from community_bot.command_registry import get_command, load_registry, restore_defaults, restore_manual_ban_once

    db = Database(tmp_path / "manual_ban.db")
    await db.initialize()
    options = dict(kind="builtin", enabled=False, title="Бан", description="Ручной бан",
                   aliases=["блок"], ttl_seconds=45, scope="private", reply_text="", options={})
    await db.save_command_override("ban", **options)
    await db.save_command_override("mute", **options)
    try:
        await restore_manual_ban_once(db)
        await load_registry(db)
        ban = get_command("ban")
        assert ban.enabled and ban.scope == "group" and ban.ttl == 45
        assert "бан" in ban.aliases and "блок" in ban.aliases
        assert not get_command("mute").enabled
        await db.save_command_override("ban", **options)
        await restore_manual_ban_once(db)
        await load_registry(db)
        assert not get_command("ban").enabled
    finally:
        restore_defaults()

@pytest.mark.parametrize(("handler", "text", "action"), [
    (group.mute_member, "Нора мут", "mute"),
    (group.ban_member, "Нора бан", "ban"),
    (group.warn_member, "Нора варн", "warn"),
])
async def test_manual_sanctions_allow_bare_commands_only_for_owner(env, monkeypatch, handler, text, action):
    db, settings, bot = env
    errors = AsyncMock()
    monkeypatch.setattr(group, "message_error", errors)
    initial_warnings = (await db.get_user(7))["warnings"]
    await handler(command(text), db, settings, bot)
    errors.assert_awaited_once()
    bot.restrict_chat_member.assert_not_awaited()
    bot.ban_chat_member.assert_not_awaited()
    assert (await db.get_user(7))["warnings"] == initial_warnings

    errors.reset_mock()
    now = datetime.now(UTC)
    await handler(command(text, actor=22), db, settings, bot)
    errors.assert_not_awaited()
    entry = await db.fetchone("SELECT reason FROM admin_audit_log WHERE action=? AND actor_id=22", (action,))
    assert entry is not None and not entry["reason"]
    if action == "mute":
        assert bot.restrict_chat_member.await_args.args == (GROUP, 7)
        assert now + timedelta(hours=1) <= bot.restrict_chat_member.await_args.kwargs["until_date"]
    elif action == "ban":
        assert bot.ban_chat_member.await_args.args == (GROUP, 7)
        assert now + timedelta(days=1) <= bot.ban_chat_member.await_args.kwargs["until_date"]
    else:
        assert (await db.get_user(7))["warnings"] == initial_warnings + 1
        bot.restrict_chat_member.assert_not_awaited()


@pytest.mark.parametrize(("handler", "text"), [
    (group.mute_member, "Нора мут"),
    (group.ban_member, "Нора бан"),
    (group.warn_member, "Нора варн"),
])
@pytest.mark.parametrize(("target", "status", "error"), [
    (99, ChatMemberStatus.MEMBER, "Нора не может"),
    (20, ChatMemberStatus.MEMBER, "администраторам"),
    (7, ChatMemberStatus.ADMINISTRATOR, "администраторам"),
    (7, ChatMemberStatus.CREATOR, "администраторам"),
])
async def test_manual_sanctions_do_not_touch_protected_targets(
    env, monkeypatch, handler, text, target, status, error,
):
    db, settings, bot = env
    errors = AsyncMock()
    monkeypatch.setattr(group, "message_error", errors)
    bot.get_chat_member.return_value = SimpleNamespace(status=status)

    await handler(command(text, actor=22, target=target), db, settings, bot)

    errors.assert_awaited_once()
    assert error in errors.await_args.args[1]
    bot.restrict_chat_member.assert_not_awaited()
    bot.ban_chat_member.assert_not_awaited()
    assert await db.fetchone("SELECT id FROM admin_audit_log WHERE actor_id=22 AND action IN ('ban', 'mute', 'warn')") is None


async def test_staff_can_still_warn_without_rule_code_when_reason_is_given(env):
    db, settings, bot = env
    initial_warnings = (await db.get_user(7))["warnings"]
    await group.warn_member(command("Нора варн спам"), db, settings, bot)
    assert (await db.get_user(7))["warnings"] == initial_warnings + 1
    entry = await db.fetchone("SELECT reason FROM admin_audit_log WHERE action='warn' AND actor_id=20")
    assert entry["reason"] == "спам"


@pytest.mark.parametrize(("code", "label"), [
    ("2.1.1", "Предупреждение"),
    ("2.1.4", "Мут на 1 сут. и предупреждение"),
    ("2.4.5", "Бессрочный бан"),
])
async def test_public_rule_receipt_names_actor_and_sanction_without_expiry(env, monkeypatch, code, label):
    from community_bot.ephemeral import _PERMANENT_NOTICE, current_reply_ttl, reply_ttl
    from community_bot.group_message_close import _SKIP_GROUP_CLOSE

    db, settings, bot = env
    personal = AsyncMock()
    monkeypatch.setattr(group, "personal_reply", personal)
    message = command(f"Нора нарушение {code}")

    async def public_answer(text, **kwargs):
        assert current_reply_ttl() is None
        assert _PERMANENT_NOTICE.get()
        assert _SKIP_GROUP_CLOSE.get()
        assert "Дело №" in text and code in text
        assert "Участник:" in text and "tg://user?id=7" in text
        assert "Выдал:" in text and "tg://user?id=20" in text and "Модератор" in text
        assert f"Санкция: <b>{label}</b>" in text
        assert kwargs["parse_mode"] == "HTML"

    message.answer.side_effect = public_answer
    message.reply.side_effect = public_answer
    with reply_ttl(15):
        await punish_by_rule(message, db, settings, bot)
        assert current_reply_ttl() == 15
    assert message.answer.await_count + message.reply.await_count == 1
    personal.assert_not_awaited()
    bot.send_message.assert_awaited_once()
    assert f"Санкция: {label}" in bot.send_message.await_args.args[1]
    assert "Выдал: Модератор" in bot.send_message.await_args.args[1]


async def test_private_evidence_receipt_stays_recipient_only(env, monkeypatch):
    db, settings, bot = env
    personal = AsyncMock()
    monkeypatch.setattr(group, "personal_reply", personal)
    message = command("Нора нарушение 2.3.1 лс")
    await punish_by_rule(message, db, settings, bot)
    message.answer.assert_not_awaited()
    message.reply.assert_not_awaited()
    personal.assert_awaited_once()
    assert "Предупреждение" in personal.await_args.args[1]
    assert "Выдал:" in personal.await_args.args[1]
    assert not personal.await_args.kwargs.get("short", False)


def test_stacked_rule_sanctions_and_shared_families():
    codes, private = rules.parse_codes(["2.1.4,", "2.4.1,2.4.1"])
    assert codes == ("2.1.4", "2.4.1")
    assert rules.decide(codes, private, [], NOW).sanction == rules.Sanction("mute", 2, 2)
    assert rules.decide(("2.1.1", "2.2.1"), False, [], NOW).sanction == rules.Sanction("warn", 0, 2)
    assert rules.decide(("2.3.1", "2.3.2"), False, [], NOW).sanction == rules.MUTE
    assert rules.decide(("2.1.5", "2.5.1"), False, [], NOW).sanction == rules.Sanction("ban", 36)
    assert rules.decide(("2.1.5", "2.1.4"), False, [], NOW).sanction == rules.Sanction("ban", 31)
    assert rules.decide(("2.1.5", "2.4.5"), False, [], NOW).sanction == rules.FOREVER
    assert rules.decide(("2.3.1", "2.4.1"), True, [], NOW).sanction == rules.Sanction("mute", 1, 2)


def test_stacked_warnings_count_toward_recidivism_without_retroactive_change():
    legacy = rules.Case(1, NOW - 1, (), 0, ("2.1.1", "2.2.1"), ())
    modern = rules.Case(1, NOW - 1, (), 0, ("2.1.1", "2.2.1"), (), stacked=True)
    assert rules.decide(("2.7.1",), False, [legacy], NOW).sanction == rules.WARN
    assert rules.decide(("2.7.1",), False, [modern], NOW).sanction == rules.BAN_2


async def test_comma_separated_stacked_rule_applies_single_combined_mute(env, monkeypatch):
    db, settings, bot = env
    personal = AsyncMock()
    monkeypatch.setattr(group, "personal_reply", personal)
    message = command("Нора нарушение 2.1.4, 2.4.1")
    before = datetime.now(UTC)
    await punish_by_rule(message, db, settings, bot)
    bot.restrict_chat_member.assert_awaited_once()
    assert bot.restrict_chat_member.await_args.kwargs["until_date"] >= before + timedelta(days=2)
    recorded = next(iter((await rules.case_history(db, 7)).values()))
    assert recorded.stacked and recorded.days == 2
    assert set(recorded.warned) == {"2.1.4", "2.4.1"}
    assert "Мут на 2 сут. и 2 предупреждения" in bot.send_message.await_args.args[1]


async def test_rule_history_is_staff_only_and_shows_voided_cases(env, monkeypatch):
    db, settings, bot = env
    personal = AsyncMock()
    errors = AsyncMock()
    monkeypatch.setattr(group, "personal_reply", personal)
    monkeypatch.setattr(group, "message_error", errors)
    await punish_by_rule(command("Нора нарушение 2.1.1"), db, settings, bot)
    entry = next(iter((await rules.case_history(db, 7)).values()))
    await void_rule_case(command(f"Нора отменить нарушение {entry.audit_id} ошибка", target=None), db, settings)
    personal.reset_mock()
    denied = command("Нора нарушения", actor=8, target=None)
    await group.rule_history(denied, db, settings)
    errors.assert_awaited_once()
    personal.assert_not_awaited()
    allowed = command("Нора нарушения", actor=20, target=None)
    assert await command_or_alias("rulehistory")(allowed)
    await group.rule_history(allowed, db, settings)
    personal.assert_awaited_once()
    text = personal.await_args.args[1]
    assert f"№{entry.audit_id}" in text and "Отменено" in text
    assert "2.1.1" in text and "Выдал:" in text
    assert not personal.await_args.kwargs.get("short", False)
    allowed.answer.assert_not_awaited()


async def test_permanent_moderation_notice_skips_bot_message_tracking(monkeypatch):
    from aiogram.methods import SendMessage
    from aiogram.types import Message
    from community_bot import ephemeral

    sent = Message.model_construct(
        message_id=501, chat=SimpleNamespace(type="supergroup", id=GROUP),
    )
    bot = SimpleNamespace(community_db=SimpleNamespace(remember_bot_message=AsyncMock()))
    schedule = AsyncMock()
    monkeypatch.setattr(ephemeral, "_schedule", schedule)
    middleware = ephemeral.EphemeralSendMiddleware()
    with ephemeral.reply_ttl(15), ephemeral.permanent_moderation_notice():
        result = await middleware(AsyncMock(return_value=sent), bot, SendMessage(chat_id=GROUP, text="Дело"))
    assert result is sent
    schedule.assert_not_called()
    bot.community_db.remember_bot_message.assert_not_called()
