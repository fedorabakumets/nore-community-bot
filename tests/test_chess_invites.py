from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from community_bot import chess_api, chess_invites, game_invitations
from community_bot.database import Database
from community_bot.miniapp import protection
from tests.test_chess_open import auth


async def test_chess_friend_cards_use_existing_delivery_and_recipient_bound_link(tmp_path):
    db = Database(tmp_path / "chess-invites.db")
    await db.initialize()
    for person in (7, 8, 9):
        await db.ensure_user(person, telegram_name="Аня & Nora" if person == 7 else f"Друг {person}")
        await db.update_profile(person, "profile_name", "Аня & Nora" if person == 7 else f"Друг {person}")
        await db.update_profile(person, "birth_date", "2000-01-01")
    await db.execute(
        "INSERT INTO mini_friendships(low_id,high_id,requester_id,status,token,created_at,updated_at,expires_at) "
        "VALUES(7,8,7,'accepted','friends','2026-12-10','2026-12-10',unixepoch()+1)"
    )

    send = AsyncMock(return_value=SimpleNamespace(message_id=108))
    bot = SimpleNamespace(me=AsyncMock(return_value=SimpleNamespace(username="nora_test_bot")), send_rich_message=send)
    app = web.Application(middlewares=[protection])
    app["settings"] = SimpleNamespace(bot_token="test-token", is_owner=lambda uid: False, community_chat_id=-100)
    app["db"] = db
    app["bot"] = bot
    chess_api.register(app)
    chess_invites.register(app)
    app.router.add_post("/api/games/invite", game_invitations.open_invitation)
    async with TestClient(TestServer(app)) as client:
        created = await client.post("/api/chess", json={}, headers=auth(7))
        room = (await created.json())["room"]["id"]
        url = f"/api/chess/{room}/invite"
        assert (await client.post(url, json={"user_id": 8})).status == 401
        assert (await client.post(url, json={"user_id": 8}, headers=auth(9))).status == 403
        assert (await client.post(url, json={"user_id": 9}, headers=auth(7))).status == 403
        assert (await client.post(url, json={"user_id": 8}, headers=auth(7))).status == 200
        assert (await client.post(url, json={"user_id": 8}, headers=auth(7))).status == 409

        (record,) = await chess_invites.incoming(db, 8)
        token = record["token"]
        assert token != room
        assert record["host_name"] == "Аня & Nora"
        assert not await chess_invites.incoming(db, 9)
        assert (await chess_invites.lobbies(db, 7))[0]["id"] == room
        assert (await chess_invites.lobbies(db, 8))[0] == {
            "id": token, "title": "Аня & Nora", "game": "chess", "players": 1,
            "capacity": 2, "locked": True, "stake": 0, "action": "invite",
        }
        notice = await db.fetchone("SELECT user_id,text FROM notify_inbox WHERE id=?", (record["notice_id"],))
        assert notice["user_id"] == 8 and "Аня &amp; Nora" in notice["text"]
        by_chat = {call.args[0]: call.kwargs for call in send.await_args_list}
        assert set(by_chat) == {-100, 8}
        assert by_chat[-100]["ephemeral_message_parameters"].receiver_user_id == 8
        assert "ephemeral_message_parameters" not in by_chat[8]
        assert all(
            params["rich_message"].blocks[1].buttons[1].url
            == f"https://t.me/nora_test_bot?startapp=nora_inv_chess_8_{token}" for params in by_chat.values()
        )

        invite_url = "/api/games/invite"
        payload = {"game": "chess", "room_id": token, "recipient": 8}
        assert (await client.post(invite_url, json=payload, headers=auth(9))).status == 403
        assert (await client.post(invite_url, json={**payload, "recipient": 9}, headers=auth(9))).status == 409
        resolved = await client.post(invite_url, json=payload, headers=auth(8))
        assert (await resolved.json())["room_id"] == room
        await db.execute("UPDATE mini_friendships SET status='closed' WHERE low_id=7 AND high_id=8")
        assert not await chess_invites.incoming(db, 8)
        assert (await client.post(invite_url, json=payload, headers=auth(8))).status == 409
