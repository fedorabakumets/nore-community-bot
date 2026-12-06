import json
import time

from aiohttp.test_utils import make_mocked_request
from test_miniapp import Request, db, signed  # noqa: F401

from community_bot.miniapp import protection
from community_bot.uno_api import TABLES, Tables, handle


async def test_uno_role_gate_rooms_and_reactions(db):  # noqa: F811
    await db.set_role(7, "tester")
    await db.set_role(8, "admin")
    await db.add_cookies(8, 11, "test")
    tables = Tables()
    settings = Request(db).app["settings"]

    async def call(uid, body=None, *, authenticated=True):
        headers = {"Authorization": "tma " + signed(uid=uid, date=int(time.time()))} if authenticated else {}
        request = make_mocked_request(
            "GET" if body is None else "POST", "/api/uno",
            headers=headers, app={"db": db, "settings": settings, TABLES: tables},
        )

        async def game(req):
            async def read_json():
                return body
            req.json = read_json
            return await handle(req)

        response = await protection(request, game)
        return response.status, json.loads(response.body)

    assert (await call(7, authenticated=False))[0] == 401
    status, payload = await call(7, {"action": "create"})
    assert status == 200
    code = payload["room"]["code"]
    assert payload["account"] == {"name": "Тест", "cookies": 100}
    assert (await call(8, {"action": "join", "code": code.lower()}))[0] == 200
    assert (await call(8, {"action": "join", "code": code}))[0] == 200
    assert len(tables.rooms[code].seats) == 2
    assert (await call(8, {"action": "join", "code": "ZZZZZ1"}))[0] == 409
    assert (await call(8, {"action": "start"}))[0] == 409
    _, payload = await call(7, {"action": "start"})
    room = payload["room"]
    _, guest = await call(8)
    assert guest["account"] == {"name": "Тест", "cookies": 111}
    assert len(room["hand"]) == len(guest["room"]["hand"]) == 7
    assert room["discard"] == [room["top"]]
    assert room["discard_count"] == 1 and room["deck_count"] == 93
    assert room["direction"] == 1
    assert room["turn_id"] == 1 and room["turn_ms"] == 60_000
    assert 0 < guest["room"]["turn_ms"] <= 60_000
    assert not ({card["id"] for card in room["hand"]} & {card["id"] for card in guest["room"]["hand"]})
    assert all(set(seat) == {"name", "count", "bot"} for seat in guest["room"]["seats"])
    await db.update_profile(7, "profile_name", "Новое имя")
    await db.add_cookies(7, 5, "test")
    _, host = await call(7)
    _, guest = await call(8)
    assert host["account"] == {"name": "Новое имя", "cookies": 105}
    assert guest["room"]["seats"][0]["name"] == "Новое имя"
    assert guest["account"]["cookies"] == 111
    _, reaction = await call(8, {"action": "reaction", "sticker": "fox"})
    _, reply = await call(7)
    assert reply["room"]["reaction"] == reaction["room"]["reaction"]
    assert (await call(8, {"action": "draw", "revision": room["revision"]}))[0] == 409
    assert (await call(7, {"action": "draw", "revision": room["revision"] - 1}))[0] == 409
    status, drawn = await call(7, {"action": "draw", "revision": room["revision"]})
    assert status == 200
    assert drawn["room"]["turn_id"] == room["turn_id"] + 1
    assert drawn["room"]["turn_ms"] == 60_000
    assert drawn["room"]["move"] == {"kind": "draw", "seat": 0, "revision": drawn["room"]["revision"]}
    await db.set_role(8, "member")
    assert await call(8, {"action": "join", "code": code}) == (403, {"error": "SOON"})
    assert await call(8) == (403, {"error": "SOON"})
    assert (await call(7, {"action": "leave", "room_code": "OLD123"}))[0] == 409
    _, left = await call(7, {"action": "leave", "room_code": code})
    assert left == {"room": None, "account": {"name": "Новое имя", "cookies": 105}}
    assert (await call(7, {"action": "leave", "room_code": code}))[1] == left
    assert (await db.get_user(7))["cookies"] == 105


def test_practice_turns_and_room_expiry():
    tables = Tables()
    room = tables.apply(7, "Тест", {"action": "practice"}, None, 100)
    assert room.practice and room.phase == "playing" and len(room.seats) == 4 and len(room.deck) == 79
    assert room.snapshot(7, 159.5, {})["turn_ms"] == 500
    room.draw(room.seats[0], 101)
    assert room.snapshot(7, 101, {})["turn_ms"] is None
    turn = room.turn
    room.tick(101.5)
    assert room.turn == turn
    room.tick(102)
    assert room.revision == 3
    assert tables.table_for(7, 1901) is None
