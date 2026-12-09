import json

from test_miniapp import Request, db  # noqa: F401

from community_bot import poker_dec26
from community_bot.miniapp import overview


async def test_meeting_announcement_is_date_only_and_not_a_regular_event(db, monkeypatch):  # noqa: F811
    monkeypatch.setattr(poker_dec26, "registration_open", lambda: True)
    ready = json.loads((await overview(Request(db))).body)
    assert ready["home"]["poker_meeting"] == {
        "title": "Покерный турнир Норы", "date": "2026-12-26", "price": poker_dec26.ENTRY_COST,
    }
    assert not ready["events"]
    monkeypatch.setattr(poker_dec26, "registration_open", lambda: False)
    assert json.loads((await overview(Request(db))).body)["home"]["poker_meeting"] is None
