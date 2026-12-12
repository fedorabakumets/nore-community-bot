"""Approval-only migration is additive, URL-preserving, and isolated to the contest."""
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramRetryAfter
from aiogram.methods import EditChatInviteLink
from aiogram.types import ChatInviteLink, User

from community_bot import referral_campaign as campaign
from community_bot.database import Database

CHAT = -100777
URL = "https://t.me/+ContestA"
SETTINGS = SimpleNamespace(community_chat_id=CHAT)


def link(url=URL, *, approval=True, revoked=False, primary=False):
    return ChatInviteLink(
        invite_link=url, creator=User(id=100, is_bot=True, first_name="Nora"),
        creates_join_request=approval, is_primary=primary, is_revoked=revoked,
    )


@pytest.fixture
async def db(tmp_path, monkeypatch):
    monkeypatch.setattr(campaign, "END", datetime.now(UTC) + timedelta(days=2))
    db = Database(tmp_path / "links.sqlite")
    await db.initialize()
    for uid in (901, 902, 903):
        await db.ensure_user(uid, telegram_name=str(uid))
    return db


async def seed(db, uid=901, url=URL, campaign_id=campaign.CAMPAIGN):
    await db.execute(
        "INSERT INTO referral_campaign_links VALUES (?,?,?,?,?)",
        (campaign_id, uid, url, f"NORA26-{uid}", "2026-11-22"),
    )


async def test_migration_edits_only_tracked_campaign_url_and_is_idempotent(db):
    await seed(db)
    unrelated = "https://t.me/+Another"
    await seed(db, 902, unrelated, "another-contest")
    bot = SimpleNamespace(
        edit_chat_invite_link=AsyncMock(return_value=link()),
        create_chat_invite_link=AsyncMock(),
        revoke_chat_invite_link=AsyncMock(),
    )
    await campaign.migrate_contest_links_on_startup(bot, db, SETTINGS)
    await campaign.migrate_contest_links_on_startup(bot, Database(db.path), SETTINGS)
    assert await campaign.get_or_create_link(bot, db, SETTINGS, 901) == URL
    assert await campaign.link_owner(db, URL) == 901
    assert await campaign.link_owner(db, unrelated) is None
    bot.edit_chat_invite_link.assert_awaited_once_with(
        CHAT, URL, name="NORA26-901", expire_date=campaign.END, creates_join_request=True,
    )
    bot.create_chat_invite_link.assert_not_awaited()
    bot.revoke_chat_invite_link.assert_not_awaited()


@pytest.mark.parametrize("reply", [
    TelegramBadRequest(method=EditChatInviteLink(chat_id=CHAT, invite_link=URL), message="INVITE_HASH_EXPIRED"),
    link(approval=False),
    link(revoked=True),
    link(primary=True),
    link("https://t.me/+Unexpected"),
])
async def test_uneditable_link_keeps_attribution_without_claiming_safe_delivery(db, reply):
    await seed(db)
    bot = SimpleNamespace(
        edit_chat_invite_link=AsyncMock(side_effect=[reply]),
        create_chat_invite_link=AsyncMock(),
        revoke_chat_invite_link=AsyncMock(),
    )
    await campaign.migrate_contest_links_on_startup(bot, db, SETTINGS)
    assert await campaign.link_owner(db, URL) == 901
    with pytest.raises(ValueError, match="не подтвердил вход по заявке"):
        await campaign.get_or_create_link(bot, db, SETTINGS, 901)
    assert await campaign._contest_link_status(db, CHAT, 901, URL) == "uneditable"
    await campaign.migrate_contest_links_on_startup(bot, db, SETTINGS)
    bot.edit_chat_invite_link.assert_awaited_once()
    bot.create_chat_invite_link.assert_not_awaited()
    bot.revoke_chat_invite_link.assert_not_awaited()


async def test_rate_limit_retry_leaves_no_false_verified_record(db):
    await seed(db)
    method = EditChatInviteLink(chat_id=CHAT, invite_link=URL)
    retry = TelegramRetryAfter(method=method, message="Too Many Requests", retry_after=600)
    bot = SimpleNamespace(edit_chat_invite_link=AsyncMock(side_effect=[retry, link()]))

    async def sleep(seconds):
        assert seconds >= retry.retry_after
        assert await campaign._contest_link_status(db, CHAT, 901, URL) is None

    await campaign.migrate_contest_links_on_startup(bot, db, SETTINGS, sleep=sleep)
    assert await campaign._contest_link_status(db, CHAT, 901, URL) == "join_request"
    assert bot.edit_chat_invite_link.await_count == 2


async def test_new_invite_is_stored_as_already_verified(db):
    bot = SimpleNamespace(
        edit_chat_invite_link=AsyncMock(),
        create_chat_invite_link=AsyncMock(return_value=link()),
    )
    assert await campaign.get_or_create_link(bot, db, SETTINGS, 901) == URL
    await campaign.migrate_contest_links_on_startup(bot, db, SETTINGS)
    assert await campaign.link_owner(db, URL) == 901
    assert await campaign._contest_link_status(db, CHAT, 901, URL) == "join_request"
    bot.create_chat_invite_link.assert_awaited_once_with(
        CHAT, name="NORA26-901", creates_join_request=True, expire_date=campaign.END,
    )
    bot.edit_chat_invite_link.assert_not_awaited()


async def test_expired_campaign_does_not_change_tracked_invites(db, monkeypatch):
    await seed(db)
    monkeypatch.setattr(campaign, "END", datetime.now(UTC) - timedelta(seconds=1))
    bot = SimpleNamespace(edit_chat_invite_link=AsyncMock())
    await campaign.migrate_contest_links_on_startup(bot, db, SETTINGS)
    bot.edit_chat_invite_link.assert_not_awaited()
