"""Contest links and confirmed unique memberships remain one source of truth."""
import asyncio
import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.enums import ChatMemberStatus
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError
from aiogram.methods import GetChatMember

from community_bot import referral_campaign as campaign
from community_bot.community_api import status as community_status
from community_bot.database import Database


@pytest.fixture
async def setup(tmp_path):
    db = Database(tmp_path / "referrals.sqlite")
    await db.initialize()
    for uid in (101, 102, 201, 202, 203, 204):
        await db.ensure_user(uid, telegram_name=f"User {uid}")
    return db


CHAT = -100777


def membership_bot(statuses=None):
    statuses = statuses or {}

    async def lookup(chat_id, user_id):
        assert chat_id == CHAT
        state = statuses.get(user_id, ChatMemberStatus.MEMBER)
        if isinstance(state, Exception):
            raise state
        status, is_member = state if isinstance(state, tuple) else (state, False)
        return SimpleNamespace(status=status, is_member=is_member, user=SimpleNamespace(is_bot=False))

    return SimpleNamespace(get_chat_member=AsyncMock(side_effect=lookup), send_message=AsyncMock())


def event(uid: int, url: str | None = None, *, when=None):
    return SimpleNamespace(
        chat=SimpleNamespace(id=-100777),
        date=when or datetime(2026, 11, 25, 15, 0, tzinfo=UTC),
        new_chat_member=SimpleNamespace(
            user=SimpleNamespace(id=uid, is_bot=False)
        ),
        invite_link=SimpleNamespace(invite_link=url) if url else None,
    )


def request(uid: int, url: str, *, when=None):
    return SimpleNamespace(
        date=when or datetime(2026, 11, 25, 14, 0, tzinfo=UTC),
        from_user=SimpleNamespace(id=uid, is_bot=False),
        invite_link=SimpleNamespace(invite_link=url),
    )


@pytest.mark.asyncio
async def test_one_link_forever_and_repeated_dm_clicks(setup, monkeypatch):
    monkeypatch.setattr(campaign, "END", datetime.now(UTC) + timedelta(days=1))
    bot = SimpleNamespace(
        create_chat_invite_link=AsyncMock(
            return_value=SimpleNamespace(invite_link="https://t.me/+NoraA")
        ),
        edit_chat_invite_link=AsyncMock(return_value=SimpleNamespace(
            invite_link="https://t.me/+NoraA", creates_join_request=True, is_revoked=False, is_primary=False,
        )),
    )
    settings = SimpleNamespace(community_chat_id=-100777)
    # Seed via a preexisting persistent link to make this time-independent.
    await setup.execute(
        "INSERT INTO referral_campaign_links "
        "(campaign,user_id,invite_link,invite_name,created_at) VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, 101, "https://t.me/+NoraA", "NORA26-101", "2026-11-22"),
    )
    assert await campaign.get_or_create_link(bot, setup, settings, 101) == "https://t.me/+NoraA"
    assert await campaign.get_or_create_link(bot, setup, settings, 101) == "https://t.me/+NoraA"
    bot.create_chat_invite_link.assert_not_awaited()
    bot.edit_chat_invite_link.assert_awaited_once()


@pytest.mark.asyncio
async def test_verified_join_counts_only_once(setup):
    await setup.execute(
        "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, 101, "https://t.me/+NoraA", "NORA26-101", "2026-11-22"),
    )
    first = event(201, "https://t.me/+NoraA")
    assert await campaign.record_join(setup, first)
    assert not await campaign.record_join(setup, first)
    assert not await campaign.record_join(setup, event(101, "https://t.me/+NoraA"))
    assert not await campaign.record_join(setup, event(202, "https://t.me/+Foreign"))
    assert (await campaign.leaderboard(setup, membership_bot(), CHAT))[0]["invites"] == 1


@pytest.mark.asyncio
async def test_request_fallback_is_only_used_if_event_has_no_other_link(setup):
    await setup.execute(
        "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, 101, "https://t.me/+NoraA", "NORA26-101", "2026-11-22"),
    )
    await campaign.remember_request(setup, request(201, "https://t.me/+NoraA"))
    assert not await campaign.record_join(setup, event(201, "https://t.me/+Other"))
    assert await campaign.record_join(setup, event(201))
    assert (await campaign.leaderboard(setup, membership_bot(), CHAT))[0]["invites"] == 1


@pytest.mark.asyncio
async def test_old_member_and_duplicate_cross_referrer_are_rejected(setup):
    await setup.execute(
        "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, 101, "https://t.me/+NoraA", "NORA26-101", "2026-11-22"),
    )
    await setup.execute(
        "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, 102, "https://t.me/+NoraB", "NORA26-102", "2026-11-22"),
    )
    await setup.set_bot_state("community_join:-100777:202", "2026-10-01")
    assert not await campaign.record_join(setup, event(202, "https://t.me/+NoraA"))
    await setup.execute(
        "INSERT INTO daily_scores(user_id,day,chat_id,messages) VALUES(?,?,?,?)",
        (203, "2026-11-01", -100777, 10),
    )
    assert not await campaign.record_join(setup, event(203, "https://t.me/+NoraA"))
    assert await campaign.record_join(setup, event(204, "https://t.me/+NoraA"))
    assert not await campaign.record_join(setup, event(204, "https://t.me/+NoraB"))
    assert (await campaign.leaderboard(setup, membership_bot(), CHAT))[0]["invites"] == 1


@pytest.mark.asyncio
async def test_expired_join_and_empty_board(setup):
    await setup.execute(
        "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, 101, "https://t.me/+NoraA", "NORA26-101", "2026-11-22"),
    )
    assert await campaign.leaderboard(setup, membership_bot(), CHAT) == []
    assert not await campaign.record_join(
        setup, event(201, "https://t.me/+NoraA", when=campaign.END + timedelta(seconds=1)),
    )

async def seed_two_inviters(db):
    for uid, url in ((101, "https://t.me/+NoraA"), (102, "https://t.me/+NoraB")):
        await db.execute(
            "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
            (campaign.CAMPAIGN, uid, url, f"NORA26-{uid}", "2026-11-22"),
        )
    for uid, inviter in ((201, 101), (202, 101), (203, 102), (204, 102)):
        await db.execute("INSERT INTO referral_campaign_joins VALUES(?,?,?,?)",
                         (campaign.CAMPAIGN, uid, inviter, f"2026-11-25T{12+(uid%4):02d}:00:00+00:00"))


async def test_existing_bans_leaves_and_restricted_members_change_ranking(setup):
    from community_bot.referral_standings import note_membership

    await seed_two_inviters(setup)
    bot = membership_bot({
        201: ChatMemberStatus.KICKED,
        202: ChatMemberStatus.LEFT,
        203: (ChatMemberStatus.RESTRICTED, True),
        204: (ChatMemberStatus.RESTRICTED, False),
    })
    board = await campaign.leaderboard(setup, bot, CHAT)
    assert [(row["user_id"], row["invites"]) for row in board] == [(102, 1)]
    assert bot.get_chat_member.await_count == 6
    note_membership(bot, CHAT, 203, False)
    assert await campaign.leaderboard(setup, bot, CHAT) == []
    note_membership(bot, CHAT, 203, True)
    note_membership(bot, CHAT, 102, False)
    assert await campaign.leaderboard(setup, bot, CHAT) == []
    assert bot.get_chat_member.await_count == 6


async def test_payout_rechecks_membership_defers_on_error_and_freezes_confirmed_board(setup, monkeypatch):
    from community_bot.referral_standings import MembershipUnavailable, note_membership

    await seed_two_inviters(setup)
    monkeypatch.setattr(campaign, "END", datetime(2000, 1, 1, tzinfo=UTC))
    await setup.set_bot_state(campaign.POST_KEY, "1")
    bot = membership_bot({
        201: ChatMemberStatus.KICKED,
        202: ChatMemberStatus.LEFT,
        204: TelegramForbiddenError(GetChatMember(chat_id=CHAT, user_id=204), "test"),
    })
    initial = (await setup.get_user(102))["cookies"]
    note_membership(bot, CHAT, 204, True)
    with pytest.raises(MembershipUnavailable):
        await campaign.award_finished_contest(bot, setup, CHAT)
    assert not await setup.get_bot_state(campaign.AWARD_KEY)
    assert (await setup.get_user(102))["cookies"] == initial

    okay = membership_bot({201: ChatMemberStatus.KICKED, 202: ChatMemberStatus.LEFT})
    await campaign.leaderboard(setup, okay, CHAT)  # Fulfil the display cache.
    okay.get_chat_member.reset_mock()
    assert await campaign.award_finished_contest(okay, setup, CHAT) == [(102, 1000)]
    assert okay.get_chat_member.await_count == 6
    assert (await setup.get_user(102))["cookies"] == initial + 1000
    note_membership(okay, CHAT, 102, False)
    assert (await campaign.leaderboard(setup, okay, CHAT))[0]["user_id"] == 102
    assert await campaign.award_finished_contest(okay, setup, CHAT) == []


async def test_existing_eight_invites_show_only_chat_members(setup):
    inviter = 101
    await setup.execute(
        "INSERT INTO referral_campaign_links VALUES(?,?,?,?,?)",
        (campaign.CAMPAIGN, inviter, "https://t.me/+NoraEight", "NORA26-101", "2026-11-22"),
    )
    for uid in range(201, 209):
        await setup.ensure_user(uid, telegram_name=f"Guest {uid}")
        await setup.execute(
            "INSERT INTO referral_campaign_joins VALUES(?,?,?,?)",
            (campaign.CAMPAIGN, uid, inviter, "2026-11-25T12:00:00+00:00"),
        )

    bot = membership_bot({
        201: ChatMemberStatus.KICKED,
        202: ChatMemberStatus.KICKED,
        203: ChatMemberStatus.LEFT,
        204: (ChatMemberStatus.RESTRICTED, False),
        205: (ChatMemberStatus.RESTRICTED, True),
    })
    class Request(dict):
        app = {
            "db": setup,
            "settings": SimpleNamespace(
                community_chat_id=CHAT, is_owner=lambda uid: uid == inviter, moderator_ids=set(),
            ),
            "bot": bot,
        }

    request = Request(actor={"id": inviter})
    result = json.loads((await community_status(request)).body)
    assert result["referral_contest"]["board_available"] is True
    assert [(row["id"], row["invites"]) for row in result["boards"]["invites"]] == [(inviter, 4)]
    assert bot.send_message.await_count == 0
    assert result["referral_contest"]["board_partial"] is False
    partial_bot = membership_bot({
        201: ChatMemberStatus.KICKED,
        202: TelegramBadRequest(GetChatMember(chat_id=CHAT, user_id=202), "USER_NOT_PARTICIPANT"),
        203: ChatMemberStatus.LEFT,
        204: (ChatMemberStatus.RESTRICTED, False),
        205: TelegramForbiddenError(GetChatMember(chat_id=CHAT, user_id=205), "test"),
    })
    request.app["bot"] = partial_bot
    result = json.loads((await community_status(request)).body)
    assert result["referral_contest"]["board_available"] is True
    assert result["referral_contest"]["board_partial"] is True
    assert [(row["id"], row["invites"]) for row in result["boards"]["invites"]] == [(inviter, 3)]

    unavailable = membership_bot()
    unavailable.get_chat_member.side_effect = TelegramForbiddenError(
        GetChatMember(chat_id=CHAT, user_id=inviter), "test",
    )
    request.app["bot"] = unavailable
    result = json.loads((await community_status(request)).body)
    assert result["referral_contest"]["board_available"] is False
    assert result["boards"]["invites"] == []


async def test_display_deadline_keeps_only_completed_membership_lookups(setup, monkeypatch):
    from community_bot import referral_standings

    await seed_two_inviters(setup)
    monkeypatch.setattr(referral_standings, "BOARD_DEADLINE", 0.1)
    bot = membership_bot({
        201: ChatMemberStatus.KICKED, 203: ChatMemberStatus.LEFT,
    })
    lookup = bot.get_chat_member.side_effect

    async def one_request_hangs(chat_id, uid):
        if uid == 204:
            await asyncio.sleep(10)
        return await lookup(chat_id, uid)

    bot.get_chat_member.side_effect = one_request_hangs
    partial = await campaign.leaderboard_status(setup, bot, CHAT)
    assert partial.pending == 1
    assert [(row["user_id"], row["invites"]) for row in partial.rows] == [(101, 1)]
    bot.get_chat_member.side_effect = lookup
    bot.get_chat_member.reset_mock()
    complete = await campaign.leaderboard_status(setup, bot, CHAT)
    assert complete.pending == 0
    assert [(row["user_id"], row["invites"]) for row in complete.rows] == [(102, 1), (101, 1)]
    bot.get_chat_member.assert_awaited_once_with(CHAT, 204)
