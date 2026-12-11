import json
from types import SimpleNamespace

import pytest

from community_bot.database import Database
from community_bot.pet_companion import change_room, prepare_room
from community_bot.pet_gallery import gallery


@pytest.fixture
async def env(tmp_path):
    db = Database(tmp_path / "gallery.sqlite3")
    await db.initialize()
    for uid in (1, 2, 3):
        await db.ensure_user(uid, f"person{uid}", f"Владелец {uid}")
        await db.execute("UPDATE users SET profile_name=?,birth_date='2000-01-01',cookies=1000 WHERE user_id=?",
                         (f"Владелец {uid}", uid))
        assert (await db.purchase_pet(uid, "fox", f"Лис {uid}", 1))[0]
    settings = SimpleNamespace(community_chat_id=0, moderator_ids=set(), is_owner=lambda _: False)
    return SimpleNamespace(db=db, settings=settings)


def request(env, **query):
    class Request(dict):
        pass

    req = Request(actor={"id": 1})
    req.app = {"db": env.db, "settings": env.settings}
    req.query = query
    return req


def content(response):
    return json.loads(response.text)


async def test_gallery_only_exposes_equipped_appearances_not_wallet_inventory_or_care(env):
    quote = await prepare_room(env.db, 2, "scarf")
    assert (await change_room(env.db, 2, "buy", token=quote["token"]))[0]
    result = content(await gallery(request(env)))
    assert [item["owner"]["id"] for item in result["items"]] == [2, 3]
    pet = result["items"][0]["pet"]
    assert set(pet) == {"name", "species", "level", "equipped"}
    assert pet["equipped"] == {"accessory": "scarf"}
    assert set(result["items"][0]["owner"]) == {"id", "name"}
    assert result["next_offset"] is None


async def test_gallery_respects_photo_visibility_and_rechecks_direct_comparison(env):
    await env.db.execute("UPDATE users SET profile_private=1 WHERE user_id=2")
    assert content(await gallery(request(env, target="2")))["items"] == []
    await env.db.set_bot_state("profile_visibility:2", '{"avatar":true}')
    assert len(content(await gallery(request(env, target="2")))["items"]) == 1
    await env.db.set_bot_state("profile_visibility:2", '{"avatar":false}')
    assert content(await gallery(request(env, target="2")))["items"] == []


@pytest.mark.parametrize("blocker,blocked", [(1, 2), (2, 1)])
async def test_gallery_excludes_blocked_in_both_directions(env, blocker, blocked):
    await env.db.execute(
        "INSERT INTO mini_friend_blocks VALUES(?,?,?,?)", (blocker, blocked, "test", "2026-01-01"),
    )
    assert content(await gallery(request(env, target="2")))["items"] == []


async def test_gallery_search_pagination_disabled_and_bots(env):
    assert [x["owner"]["id"] for x in content(await gallery(request(env, q="Лис 3")))["items"]] == [3]
    assert content(await gallery(request(env, offset="20")))["items"] == []
    await env.db.set_bot_state("telegram_is_bot:2", "1")
    assert content(await gallery(request(env, target="2")))["items"] == []
    await env.db.execute("UPDATE feature_flags SET enabled=0 WHERE key='tamagotchi'")
    assert content(await gallery(request(env)))["items"] == []


@pytest.mark.parametrize("query", [{"offset": "-1"}, {"offset": "0;DROP"}, {"q": "x" * 49},
                                  {"target": "-1"}, {"target": "0"}, {"target": "NaN"}])
async def test_gallery_rejects_bad_queries(env, query):
    with pytest.raises(ValueError):
        await gallery(request(env, **query))


async def test_premium_accessories_use_existing_confirmed_purchase_and_slot_rules(env):
    quote = await prepare_room(env.db, 1, "crown")
    before = (await env.db.get_user(1))["cookies"]
    assert not (await change_room(env.db, 2, "buy", token=quote["token"]))[0]
    assert (await change_room(env.db, 1, "buy", token=quote["token"]))[0]
    assert not (await change_room(env.db, 1, "buy", token=quote["token"]))[0]
    assert (await env.db.get_user(1))["cookies"] == before - 180
    assert (await change_room(env.db, 1, "remove", slot="accessory"))[0]
    assert (await change_room(env.db, 1, "equip", item_id="crown"))[0]


async def test_gallery_excludes_active_bans_and_unregistered_owners(env):
    await env.db.set_bot_state("ban_reset:2", '{"active":true}')
    assert content(await gallery(request(env, target="2")))["items"] == []
    await env.db.execute("UPDATE users SET birth_date=NULL WHERE user_id=3")
    assert content(await gallery(request(env, target="3")))["items"] == []
