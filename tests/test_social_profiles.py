import asyncio
import json
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp import web
from PIL import Image

from community_bot import social_likes
from community_bot.cabinet_api import wallet_confirm, wallet_prepare
from community_bot.database import Database
from community_bot.friends_api import mutate, snapshot
from community_bot.miniapp import save_profile_theme
from community_bot.profile_fields import profile_revision
from community_bot.profile_theme import THEME_PREFIX
from community_bot.social_profiles import avatar, heartbeat, presence_map, profile, update


@pytest.fixture
async def env(tmp_path):
    db = Database(tmp_path / "social.db")
    await db.initialize()
    await db.create_staff_role("helper45", "Помощник", 45, [])
    for uid in (7, 8, 9):
        await db.ensure_user(uid, f"person{uid}", f"Участник {uid}")
        await db.set_role(uid, "helper45")
        await db.execute(
            "UPDATE users SET profile_name=?,birth_date='2000-01-01',city='Москва',profile_bio='Био участника',"
            "avatar_file_id='avatar',cookies=100,moderator_note='secret note' WHERE user_id=?",
            (f"Участник {uid}", uid),
        )
        await db.reward_complete_profile(uid)
        await db.execute("UPDATE users SET cookies=100 WHERE user_id=?", (uid,))
    settings = SimpleNamespace(
        is_owner=lambda uid: uid == 7,
        owner_ids={7},
        moderator_ids=set(),
        restricted_reputation_threshold=0,
        timezone="Europe/Moscow",
    )
    return SimpleNamespace(db=db, settings=settings)


class Request(dict):
    def __init__(self, env, uid=8, target="9", body=None):
        super().__init__(actor={"id": uid, "first_name": f"Участник {uid}"})
        self.app = {"db": env.db, "settings": env.settings, "bot": None}
        self.match_info = {"user_id": target} if target else {}
        self.query = {}
        self.headers = {}
        self.method = "GET" if body is None else "POST"
        self.body = body

    async def json(self):
        return self.body


async def test_stored_photo_has_a_thumbnail_and_obeys_profile_privacy(env):
    output = BytesIO()
    with Image.new('RGB', (300, 150), 'blue') as image:
        image.save(output, 'JPEG')
    user = await env.db.get_user(9)
    assert await env.db.save_self_profile(9, {}, profile_revision(user), photo=output.getvalue())
    request = Request(env)
    request.query['size'] = 'thumb'
    result = await avatar(request)
    with Image.open(BytesIO(result.body)) as image:
        assert image.size == (96, 48)
    await env.db.update_profile(9, 'profile_private', 1)
    with pytest.raises(web.HTTPForbidden):
        await avatar(request)
    from community_bot.profile_visibility import set_fields

    assert await set_fields(env.db, 9, {"avatar": True})
    assert (await avatar(request)).body == result.body


async def befriend(env, a=7, b=8):
    await mutate(env.db, env.settings, a, {"action": "request", "recipient": str(b)})
    token = (await snapshot(env.db, env.settings, b))["incoming"][0]["token"]
    await mutate(env.db, env.settings, b, {"action": "accept", "target_id": a, "token": token})
    return token


async def test_video_avatar_is_available_in_profile_friends_and_tops_with_privacy(env):
    from community_bot.community_api import card
    from community_bot.miniapp import avatar as own_avatar

    await env.db.update_profile(9, "avatar_media_type", "video")
    await befriend(env, 8, 9)
    target = await env.db.get_user(9)
    assert (await card(env.db, env.settings, 8, target))["has_avatar"]
    assert (await snapshot(env.db, env.settings, 8))["friends"][0]["has_avatar"]
    request = Request(env)
    assert json.loads((await profile(request)).body)["has_avatar"]

    load = AsyncMock(return_value=b"mp4")
    request.app["media_images"] = SimpleNamespace(avatar_video=load)
    result = await avatar(request)
    assert result.content_type == "video/mp4"
    assert result.body == b"mp4"
    load.assert_awaited_once_with("avatar", thumb=False)
    request.query["size"] = "thumb"
    preview = await avatar(request)
    load.assert_awaited_with("avatar", thumb=True)
    assert preview.headers["ETag"] != result.headers["ETag"]
    request.headers["If-None-Match"] = preview.headers["ETag"]
    assert (await avatar(request)).status == 304
    assert load.await_count == 2

    await env.db.update_profile(9, "profile_private", 1)
    with pytest.raises(web.HTTPForbidden):
        await avatar(request)
    assert load.await_count == 2
    assert not (await snapshot(env.db, env.settings, 8))["friends"][0]["has_avatar"]
    owner_request = Request(env, uid=9)
    owner_request.app["media_images"] = request.app["media_images"]
    own = await own_avatar(owner_request)
    assert own.content_type == "video/mp4"
    owner_request.headers["If-None-Match"] = own.headers["ETag"]
    assert (await own_avatar(owner_request)).status == 304
    assert load.await_count == 3


async def test_presence_tracks_foreground_sessions_stale_sequences_and_expiry(env):
    await heartbeat(env.db, 8, "a" * 20, 1, True, now=100)
    assert (await presence_map(env.db, [8], now=110))[8]["online"]
    await heartbeat(env.db, 8, "b" * 20, 1, True, now=101)
    await heartbeat(env.db, 8, "a" * 20, 3, False, now=115)
    await heartbeat(env.db, 8, "a" * 20, 2, True, now=120)  # reordered old active request
    assert (await presence_map(env.db, [8], now=130))[8]["online"]  # second window stays open
    await heartbeat(env.db, 8, "b" * 20, 2, False, now=140)
    after_exit = (await presence_map(env.db, [8], now=141))[8]
    assert not after_exit["online"]
    assert after_exit["last_exit"] == 140
    assert after_exit["last_seen"] == 140
    await heartbeat(env.db, 8, "b" * 20, 3, True, now=150)
    expired = (await presence_map(env.db, [8], now=211))[8]
    assert not expired["online"]  # missed offline falls back to TTL
    assert expired["last_seen"] == 150 and expired["last_exit"] == 115
    # Session b replaced its exit at 140 with a new active heartbeat.
    for n in range(10):
        await heartbeat(env.db, 8, str(n) * 20, 1, True, now=250 + n)
    assert (await env.db.fetchone("SELECT COUNT(*) n FROM mini_presence WHERE user_id=8"))["n"] <= 5
    with pytest.raises(ValueError):
        await heartbeat(env.db, 8, "bad", True, True)


async def test_presence_is_public_without_purchase_and_configurable_when_closed(env):
    await befriend(env)
    await heartbeat(env.db, 8, "a" * 20, 1, True)
    await env.db.execute("INSERT INTO mini_presence_settings VALUES(8,1)")
    denied = await update(Request(env, body={"hidden": True}))
    assert denied.status == 403
    assert (await snapshot(env.db, env.settings, 7))["friends"][0]["presence"]["online"]
    assert (await env.db.buy_item(8, "private_profile", 10))[0]
    p = (await snapshot(env.db, env.settings, 7))["friends"][0]["presence"]
    assert not p["visible"] and p["last_seen"] is None and p["last_exit"] is None and not p["online"]
    assert (await update(Request(env, body={"hidden": False}))).status == 200
    assert (await presence_map(env.db, [8]))[8]["online"]
    assert (await update(Request(env, body={"hidden": True}))).status == 200
    assert not (await presence_map(env.db, [8]))[8]["visible"]
    with pytest.raises(ValueError):
        await update(Request(env, body={"hidden": True, "user_id": 9}))


async def test_public_profile_shows_balance_and_presence_to_nonfriends(env):
    await heartbeat(env.db, 9, "b" * 20, 1, True)
    assert await social_likes.give(env.db, 8, 9) is None
    result = json.loads((await profile(Request(env))).body)
    assert result["id"] == 9 and result["bio"] == "Био участника" and not result["hidden"]
    assert result["presence"]["visible"] and result["presence"]["online"]
    assert result["presence"]["last_exit"] is None
    assert result["cookies"] == 100
    assert result["likes"] == 1
    assert not {"cookie_debt", "moderator_note", "avatar_file_id", "warnings", "fill_percent"} & result.keys()
    assert "secret note" not in json.dumps(result)
    await heartbeat(env.db, 9, "b" * 20, 2, False)
    exit_status = json.loads((await profile(Request(env))).body)["presence"]
    assert not exit_status["online"] and exit_status["last_exit"] == exit_status["last_seen"]
    assert exit_status["last_exit"] is not None
    await befriend(env, 8, 9)
    assert json.loads((await profile(Request(env))).body)["presence"]["visible"]
    lookup = Request(env, target=None)
    lookup.query = {"recipient": "@person9"}
    assert json.loads((await profile(lookup)).body)["id"] == 9


async def test_hidden_and_blocked_profiles_and_avatars_are_enforced_on_server(env):
    await befriend(env, 8, 9)
    await env.db.update_profile(9, "profile_private", 1)
    p = json.loads((await profile(Request(env))).body)
    assert p["hidden"] and set(p) == {"id", "name", "username", "friend", "hidden", "private", "prefix", "gifts_visible"}
    with pytest.raises(web.HTTPForbidden):
        await avatar(Request(env))
    # Existing see-private permission still works for the configured owner.
    privileged = json.loads((await profile(Request(env, uid=7))).body)
    assert not privileged["hidden"] and privileged["private"]
    assert not {"bio", "hobbies", "cookies", "reputation", "tier", "fill_percent", "likes"} & privileged.keys()
    own = json.loads((await profile(Request(env, uid=9))).body)
    assert own["cookies"] == 100 and own["bio"] == "Био участника"
    lookup = Request(env, uid=7, target=None)
    lookup.query = {"recipient": "@person9"}
    assert not {"bio", "hobbies", "cookies", "reputation", "tier"} & json.loads((await profile(lookup)).body).keys()
    await env.db.update_profile(9, "profile_private", 0)
    await mutate(env.db, env.settings, 8, {"action": "block", "target_id": 9})
    with pytest.raises(web.HTTPNotFound):
        await profile(Request(env))
    with pytest.raises(web.HTTPNotFound):
        await profile(Request(env, uid=9, target="8"))


async def test_avatar_rechecks_privacy_after_download(env):
    raw = BytesIO()
    Image.new("RGB", (50, 50), "red").save(raw, "JPEG")

    class Bot:
        async def download(self, file_id, destination):
            destination.write(raw.getvalue())
            await env.db.update_profile(9, "profile_private", 1)

    request = Request(env)
    request.app["bot"] = Bot()
    with pytest.raises(web.HTTPForbidden):
        await avatar(request)


async def test_friend_transfer_uses_shared_quote_and_is_once(env):
    await befriend(env)
    q = json.loads(
        (await wallet_prepare(Request(env, uid=7, body={"action": "transfer", "friend_id": 8, "amount": 20}))).body
    )
    assert (await env.db.get_user(7))["cookies"] == 100
    result = await asyncio.gather(*[wallet_confirm(Request(env, uid=7, body={"token": q["token"]})) for _ in range(3)])
    assert sum(r.status == 200 for r in result) == 1
    assert (await env.db.get_user(7))["cookies"] == 80
    assert (await env.db.get_user(8))["cookies"] == 100 + q["received"]


async def test_removed_friend_cannot_be_paid_by_a_stale_friend_quote(env):
    token = await befriend(env)
    q = json.loads(
        (await wallet_prepare(Request(env, uid=7, body={"action": "transfer", "friend_id": 8, "amount": 20}))).body
    )
    await mutate(env.db, env.settings, 7, {"action": "remove", "target_id": 8, "token": token})
    result = await wallet_confirm(Request(env, uid=7, body={"token": q["token"]}))
    assert result.status == 409 and "Дружба" in json.loads(result.body)["message"]
    assert (await env.db.get_user(7))["cookies"] == 100
    assert (await env.db.get_user(8))["cookies"] == 100
    with pytest.raises(ValueError):
        await wallet_prepare(Request(env, uid=7, body={"action": "transfer", "friend_id": 8, "amount": 20}))
    with pytest.raises(ValueError):
        await wallet_prepare(Request(env, uid=7, body={"action": "transfer", "friend_id": True, "amount": 20}))


async def test_privacy_requires_purchase_and_survives_reopening(env):
    from community_bot.miniapp import profile_privacy

    denied = await profile_privacy(Request(env, body={'hidden': True}))
    assert denied.status == 403
    assert not (await env.db.get_user(8))['profile_private']
    ok, _ = await env.db.buy_item(8, 'private_profile', 10)
    assert ok
    before = (await env.db.get_user(8))['cookies']
    for hidden in (False, True, True, False):
        response = await profile_privacy(Request(env, body={'hidden': hidden}))
        assert response.status == 200
        assert bool((await env.db.get_user(8))['profile_private']) == hidden
    assert await env.db.owns_profile_privacy(8)
    ok, _ = await env.db.buy_item(8, 'private_profile', 10)
    assert not ok
    assert (await env.db.get_user(8))['cookies'] == before
    with pytest.raises(ValueError):
        await profile_privacy(Request(env, body={'hidden': 'false'}))
    with pytest.raises(ValueError):
        await profile_privacy(Request(env, body={'hidden': True, 'user_id': 9}))


async def test_closed_profile_publishes_only_selected_fields_and_remembers_them(env):
    from community_bot.miniapp import profile_privacy

    uid = 9
    async def settings():
        return json.loads((await profile_privacy(Request(env, uid=uid))).body)

    before = await settings()
    assert not before["owned"] and not before["hidden"] and all(before["fields"].values())
    assert (await profile_privacy(Request(env, uid=uid, body={"fields": {"age": False}}))).status == 403
    assert (await env.db.buy_item(uid, "private_profile", 10))[0]
    initial = await settings()
    assert initial["owned"] and initial["hidden"] and not any(initial["fields"].values())
    with pytest.raises(ValueError):
        await profile_privacy(Request(env, uid=uid, body={"fields": {"birth_date": True}}))

    async def set_fields(**fields):
        response = await profile_privacy(Request(env, uid=uid, body={"fields": fields}))
        assert response.status == 200

    await asyncio.gather(set_fields(age=True), set_fields(bio=True), set_fields(avatar=True))
    visitor = json.loads((await profile(Request(env))).body)
    assert visitor["age"] and visitor["bio"] == "Био участника" and visitor["has_avatar"]
    assert "birth_date" not in visitor and "hobbies" not in visitor
    assert not visitor["presence"]["visible"]
    assert "cookies" not in visitor and "reputation" not in visitor
    await set_fields(age=False, avatar=False, cookies=True)
    visitor = json.loads((await profile(Request(env))).body)
    assert "age" not in visitor and not visitor["has_avatar"] and "bio" in visitor
    assert visitor["cookies"] == 90 and "reputation" not in visitor
    privileged = json.loads((await profile(Request(env, uid=7))).body)
    assert "age" not in privileged and not privileged["has_avatar"]
    with pytest.raises(web.HTTPForbidden):
        await avatar(Request(env, uid=7))
    assert await env.db.set_profile_privacy(uid, False)
    assert all((await settings())["fields"].values())
    assert await env.db.set_profile_privacy(uid, True)
    assert {field for field, visible in (await settings())["fields"].items() if visible} == {"bio", "cookies"}


async def test_twitch_privacy_matches_chat_and_miniapp(env):
    from community_bot.group_profile import group_profile_body
    from community_bot.miniapp import profile_privacy
    from community_bot.profile_visibility import public_fields

    uid = 9
    await env.db.update_profile(uid, "tg_channel_url", "@my_channel")
    await env.db.update_profile(uid, "twitch_url", "@my_channel")
    bot = SimpleNamespace(me=AsyncMock(return_value=SimpleNamespace(username="nora_bot")))

    async def visible_links():
        user = await env.db.get_user(uid)
        fields = await public_fields(env.db, user)
        *_, links, _, _ = await group_profile_body(env.db, env.settings, user, 8, bot, fields=fields)
        person = json.loads((await profile(Request(env))).body)
        return {button.url for button in links if button.url}, person

    tgk_url = "https://t.me/my_channel"
    twitch_url = "https://www.twitch.tv/my_channel"
    urls, person = await visible_links()
    assert {tgk_url, twitch_url} <= urls and person["twitch_url"] == twitch_url

    assert (await env.db.buy_item(uid, "private_profile", 10))[0]
    await profile_privacy(Request(env, uid=uid, body={"fields": {"channel": True}}))
    urls, person = await visible_links()
    assert tgk_url in urls and twitch_url not in urls and "twitch_url" not in person

    await profile_privacy(Request(env, uid=uid, body={"fields": {"channel": False, "twitch": True}}))
    urls, person = await visible_links()
    assert tgk_url not in urls and twitch_url in urls and person["twitch_url"] == twitch_url


async def test_privacy_gifts_and_legacy_hidden_profiles(env):
    ok, _ = await env.db.buy_item(7, 'private_profile', 10, target_id=9)
    assert ok
    await env.db.update_profile(9, 'profile_private', 0)
    assert await env.db.owns_profile_privacy(9)
    assert not await env.db.owns_profile_privacy(7)
    await env.db.update_profile(8, 'profile_private', 1)
    assert await env.db.set_profile_privacy(8, False)
    reopened = Database(env.db.path)
    assert await reopened.set_profile_privacy(8, True)


async def test_profile_color_is_available_without_likes_and_respects_privacy(env):
    db = env.db
    target_likes = f"{social_likes.COUNT_PREFIX}9"
    saved_theme = f"{THEME_PREFIX}9"
    assert json.loads((await profile(Request(env))).body)["theme"] == "black"
    await db.set_bot_state(saved_theme, "default")
    assert json.loads((await profile(Request(env))).body)["theme"] == "black"
    change = Request(env, uid=9, body={"theme": "pink"})

    spoofed = Request(env, uid=9, body={"theme": "pink", "user_id": 8})
    assert (await save_profile_theme(spoofed)).status == 400
    for invalid in ("green", ["pink"], None):
        assert (await save_profile_theme(Request(env, uid=9, body={"theme": invalid}))).status == 400
    for theme in ("black", "white", "blue", "yellow", "mint", "purple", "red", "pink"):
        change.body["theme"] = theme
        assert json.loads((await save_profile_theme(change)).body) == {"theme": theme}
        assert json.loads((await profile(Request(env))).body)["theme"] == theme

    assert json.loads((await profile(Request(env, uid=9, target="8"))).body)["theme"] == "black"
    await db.set_bot_state(target_likes, "50")
    await db.set_bot_state(target_likes, "49")
    public = json.loads((await profile(Request(env))).body)
    assert public["theme"] == "pink"
    assert public["likes"] == 49
    await db.update_profile(9, "profile_private", 1)
    assert "theme" not in json.loads((await profile(Request(env))).body)
    await db.update_profile(9, "profile_private", 0)
    change.body["theme"] = "default"
    assert json.loads((await save_profile_theme(change)).body) == {"theme": "black"}
    assert await db.get_bot_state(saved_theme) == "black"
    assert json.loads((await profile(Request(env))).body)["theme"] == "black"


async def test_profile_gift_is_paid_once_and_can_be_hidden(env):
    from community_bot.social_profiles import profile_gifts, send_profile_gift, hide_profile_gift

    await env.db.execute("UPDATE users SET city='Санкт-Петербург' WHERE user_id IN (8,9)")
    body = {"sku": "noodles", "request_id": "12345678-1234-1234-1234-123456789abc"}
    request = Request(env, uid=8, target="9", body=body)
    env.settings.community_chat_id = -10012345
    bot = AsyncMock()
    request.app["bot"] = bot
    results = await asyncio.gather(send_profile_gift(request), send_profile_gift(request))
    bot.send_message.assert_awaited_once()
    assert bot.send_message.call_args.kwargs["chat_id"] == -10012345
    assert "Доширак" in bot.send_message.call_args.kwargs["text"]
    notices = await env.db.fetchall("SELECT * FROM notify_inbox WHERE user_id=9 AND channel='gifts'")
    assert len(notices) == 1 and notices[0]["read"] == 0
    assert "Участник 8" in notices[0]["text"] and "Доширак" in notices[0]["text"]
    assert all(json.loads(result.body)["balance"] == 0 for result in results)
    assert (await env.db.get_user(8))["cookies"] == 0
    assert (await env.db.get_user(9))["cookies"] == 100
    items = json.loads((await profile_gifts(Request(env, uid=8, target="9"))).body)
    assert items["count"] == 1
    gift = items["items"][0]
    assert gift["sku"] == "noodles"
    assert gift["sender"] == "Участник 8"
    hide = Request(env, uid=8, body={"hidden": True})
    hide.match_info = {"gift_id": str(gift["id"])}
    with pytest.raises(ValueError):
        await hide_profile_gift(hide)
    hide["actor"]["id"] = 9
    await hide_profile_gift(hide)
    assert json.loads((await profile_gifts(Request(env, uid=8, target="9"))).body)["count"] == 0
    own = json.loads((await profile_gifts(Request(env, uid=9, target="9"))).body)
    assert own["count"] == 1 and own["items"][0]["hidden"] == 1
    hide.body = {"hidden": False}
    await hide_profile_gift(hide)
    assert json.loads((await profile_gifts(Request(env, uid=8, target="9"))).body)["count"] == 1


async def test_profile_gift_rejects_bad_price_private_and_insufficient_balance(env):
    from community_bot.social_profiles import profile_gifts, send_profile_gift

    await env.db.execute("UPDATE users SET city='Санкт-Петербург' WHERE user_id IN (8,9)")
    body = {"sku": "heels", "request_id": "12345678-1234-1234-1234-123456789abc"}
    with pytest.raises(ValueError):
        await send_profile_gift(Request(env, uid=8, target="9", body={**body, "price": 0}))
    await env.db.execute("UPDATE users SET cookies=499 WHERE user_id=8")
    with pytest.raises(ValueError):
        await send_profile_gift(Request(env, uid=8, target="9", body=body))
    await env.db.execute("UPDATE users SET cookies=500, cookie_debt=1 WHERE user_id=8")
    with pytest.raises(ValueError):
        await send_profile_gift(Request(env, uid=8, target="9", body=body))
    await env.db.execute("UPDATE users SET cookie_debt=0 WHERE user_id=8")
    await env.db.execute("UPDATE users SET profile_private=1 WHERE user_id=9")
    with pytest.raises(ValueError):
        await send_profile_gift(Request(env, uid=8, target="9", body=body))
    with pytest.raises(web.HTTPNotFound):
        await profile_gifts(Request(env, uid=8, target="9"))
    assert (await env.db.get_user(8))["cookies"] == 500
    assert json.loads((await profile_gifts(Request(env, uid=9, target="9"))).body)["count"] == 0


async def test_profile_self_purchase_is_atomic_and_works_with_private_profile(env):
    from community_bot.social_profiles import profile_gifts, send_profile_gift

    await env.db.execute("UPDATE users SET city='Санкт-Петербург', profile_private=1 WHERE user_id=8")
    body = {"sku": "noodles", "request_id": "12345678-1234-1234-1234-123456789abc"}
    request = Request(env, uid=8, target="8", body=body)
    results = await asyncio.gather(send_profile_gift(request), send_profile_gift(request))
    assert all(json.loads(result.body)["balance"] == 0 for result in results)
    assert (await env.db.get_user(8))["cookies"] == 0
    result = json.loads((await profile_gifts(Request(env, uid=8, target="8"))).body)
    assert result["count"] == 1 and result["items"][0]["sku"] == "noodles"
    assert not await env.db.fetchall("SELECT id FROM notify_inbox WHERE channel='gifts'")
    with pytest.raises(ValueError):
        await send_profile_gift(Request(env, uid=8, target="8", body={"sku": "heels", "request_id": "22345678-1234-1234-1234-123456789abc"}))
    assert (await env.db.get_user(8))["cookies"] == 0


async def test_retired_gifts_removed_without_changing_balance(env):
    from community_bot.social_profiles import PROFILE_GIFTS, profile_gifts
    await env.db.execute("INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) VALUES(8,9,'bear',50,'legacy-request','2026-11-30')")
    await env.db.initialize()
    assert await env.db.fetchone("SELECT id FROM profile_gifts WHERE sku='bear'") is None
    assert (await env.db.get_user(8))["cookies"] == 100
    result = json.loads((await profile_gifts(Request(env, uid=9, target="9"))).body)
    assert result["count"] == 0
    assert {key: value["price"] for key,value in PROFILE_GIFTS.items()} == {"heels":500,"noodles":100,"toilet":1000}


def test_gift_tgs_assets():
    import gzip
    from community_bot.miniapp import ROOT
    from community_bot.social_profiles import PROFILE_GIFTS
    for sku,item in PROFILE_GIFTS.items():
        assert item["animation"] == f"/gift-art/{sku}.json"
        data = json.loads(gzip.decompress((ROOT / "gift-art" / f"{sku}.tgs").read_bytes()))
        assert data["tgs"] == 1 and data["layers"] and data["w"] == 512 and data["h"] == 512



async def test_profile_gift_pins_are_limited_and_owned(env):
    from community_bot.social_profiles import pin_profile_gift, profile_gifts
    for i in range(5):
        await env.db.execute(
            "INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) VALUES(8,9,'noodles',100,?,?)",
            (f"pin-test-{i}", f"2026-11-30T00:00:0{i}+00:00"),
        )
    result = json.loads((await profile_gifts(Request(env, uid=9, target="9"))).body)
    selected = [gift for gift in result["items"] if gift["pinned"]]
    other = next(gift for gift in result["items"] if not gift["pinned"])
    assert len(selected) == 3
    body = {"source": "nora", "key": other["pin_id"], "pinned": True}
    with pytest.raises(ValueError):
        await pin_profile_gift(Request(env, uid=8, body=body))
    with pytest.raises(ValueError):
        await pin_profile_gift(Request(env, uid=9, body=body))
    await pin_profile_gift(Request(env, uid=9, body={**body, "key": selected[0]["pin_id"], "pinned": False}))
    await pin_profile_gift(Request(env, uid=9, body=body))
    result = json.loads((await profile_gifts(Request(env, uid=8, target="9"))).body)
    assert len([gift for gift in result["items"] if gift["pinned"]]) == 3
    assert next(gift for gift in result["items"] if gift["pin_id"] == other["pin_id"])["pinned"]


async def test_profile_gift_pins_have_independent_source_limits(env, monkeypatch):
    from community_bot import telegram_profile_gifts
    from community_bot.social_profiles import pin_profile_gift, profile_gifts

    imported = [dict(source="telegram", pin_id=f"{i:064x}", hidden=False,
                     created_at=f"2026-11-30T00:00:0{i}+00:00", item={}) for i in range(1, 6)]
    monkeypatch.setattr(telegram_profile_gifts, "public_gifts", AsyncMock(return_value=(imported, 5, True)))
    for i in range(5):
        await env.db.execute(
            "INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) VALUES(8,9,'noodles',100,?,?)",
            (f"two-source-{i}", f"2026-11-30T00:00:0{i}+00:00"),
        )
    result = json.loads((await profile_gifts(Request(env, uid=9, target="9"))).body)
    selected = [gift for gift in result["items"] if gift["pinned"]]
    assert len(selected) == 6
    assert sum(gift["source"] == "telegram" for gift in selected) == 3
    old = next(gift for gift in selected if gift["source"] == "telegram")
    new = next(gift for gift in result["items"] if gift["source"] == "telegram" and not gift["pinned"])
    await pin_profile_gift(Request(env, uid=9, body={"source": "telegram", "key": old["pin_id"], "pinned": False}))
    await pin_profile_gift(Request(env, uid=9, body={"source": "telegram", "key": new["pin_id"], "pinned": True}))
    result = json.loads((await profile_gifts(Request(env, uid=8, target="9"))).body)
    assert len([gift for gift in result["items"] if gift["pinned"]]) == 6
    assert next(gift for gift in result["items"] if gift["pin_id"] == new["pin_id"])["pinned"]


async def test_golden_throne_uses_unified_collectible_theme(env):
    from community_bot.social_profiles import PROFILE_GIFTS, profile_gifts
    from community_bot.profile_theme import THEMES
    db = env.db
    assert "toilet" not in THEMES
    assert PROFILE_GIFTS["toilet"]["collectible"] is True
    assert not PROFILE_GIFTS["heels"].get("collectible")
    change = Request(env, uid=9, body={"theme": "nft"})
    assert json.loads((await save_profile_theme(change)).body) == {"theme": "nft"}
    await db.execute("INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) VALUES(8,9,'toilet',1000,'golden-theme-test','2026-11-30')")
    gifts = json.loads((await profile_gifts(Request(env, uid=8, target="9"))).body)
    gift = next(gift for gift in gifts["items"] if gift.get("sku") == "toilet")
    assert gift["pinned"] and gifts["catalog"]["toilet"]["pattern"] == "/gift-art/toilet-pattern.svg"
    assert json.loads((await profile(Request(env, uid=8, target="9"))).body)["theme"] == "nft"
    await db.set_bot_state(f"{THEME_PREFIX}9", "toilet")
    assert json.loads((await profile(Request(env, uid=8, target="9"))).body)["theme"] == "nft"
    assert await db.get_bot_state(f"{THEME_PREFIX}9") == "nft"
    assert json.loads((await save_profile_theme(Request(env, uid=9, body={"theme": "toilet"}))).body) == {"theme": "nft"}


async def test_closed_profile_gift_visibility_and_nft_theme_are_independent(env):
    from community_bot.profile_visibility import set_fields
    from community_bot.social_profiles import profile_gifts, send_profile_gift

    db = env.db
    await db.execute(
        "INSERT INTO profile_gifts(sender_id,recipient_id,sku,price,request_id,created_at) "
        "VALUES(8,9,'toilet',1000,'private-theme-test','2026-11-30')"
    )
    assert (await db.buy_item(9, "private_profile", 10))[0]
    await save_profile_theme(Request(env, uid=9, body={"theme": "nft"}))
    assert not json.loads((await profile(Request(env))).body)["gifts_visible"]
    with pytest.raises(web.HTTPNotFound):
        await profile_gifts(Request(env))
    assert await set_fields(db, 9, {"avatar": True})
    visitor = json.loads((await profile(Request(env))).body)
    assert visitor["theme"] == "nft" and not visitor["gifts_visible"]
    assert "likes" not in visitor
    theme = json.loads((await profile_gifts(Request(env))).body)
    assert set(theme) == {"theme_only", "theme_backdrop"}
    assert theme["theme_backdrop"]["pattern"] == "/gift-art/toilet-pattern.svg"
    assert await set_fields(db, 9, {"avatar": False, "gifts": True})
    visitor = json.loads((await profile(Request(env))).body)
    assert visitor["gifts_visible"] and not visitor["hidden"] and "theme" not in visitor
    gifts = json.loads((await profile_gifts(Request(env))).body)
    assert gifts["count"] == 1 and gifts["items"][0]["sku"] == "toilet"
    result = await send_profile_gift(Request(env, body={
        "sku": "noodles", "request_id": "33345678-1234-1234-1234-123456789abc",
    }))
    assert json.loads(result.body)["ok"]
    assert await set_fields(db, 9, {"gifts": False})
    with pytest.raises(web.HTTPNotFound):
        await profile_gifts(Request(env))
    own = json.loads((await profile_gifts(Request(env, uid=9))).body)
    assert own["count"] == 2


async def test_closed_profile_can_receive_likes_without_exposing_count(env):
    await env.db.update_profile(9, "profile_private", 1)
    assert await social_likes.give(env.db, 8, 9) is None
    assert await social_likes.count(env.db, 9) == 1
    assert await social_likes.give(env.db, 8, 9) == social_likes.ALREADY_PROFILE_LIKED
    assert await social_likes.give(env.db, 9, 9) is not None
    assert "likes" not in json.loads((await profile(Request(env))).body)


async def test_gift_refresh_and_visibility_hints_are_owner_only(env, monkeypatch):
    from community_bot import telegram_profile_gifts
    from community_bot.profile_visibility import set_fields
    from community_bot.social_profiles import profile_gifts

    get_gifts = AsyncMock(return_value=([], 0, True))
    monkeypatch.setattr(telegram_profile_gifts, "public_gifts", get_gifts)
    await env.db.update_profile(9, "profile_private", 1)
    own = Request(env, uid=9)
    own.query["refresh"] = "1"
    result = json.loads((await profile_gifts(own)).body)
    get_gifts.assert_awaited_once_with(None, 9, refresh=True)
    assert result["public_gifts"] is False
    assert result["public_avatar"] is False

    assert await set_fields(env.db, 9, {"gifts": True})
    result = json.loads((await profile_gifts(own)).body)
    assert result["public_gifts"] is True

    other = Request(env)
    other.query["refresh"] = "1"
    result = json.loads((await profile_gifts(other)).body)
    get_gifts.assert_awaited_with(None, 9, refresh=False)
    assert "public_gifts" not in result
    assert "public_avatar" not in result


async def test_profile_pet_uses_avatar_visibility_and_exposes_only_public_look(env):
    from community_bot.profile_visibility import set_fields

    assert (await env.db.purchase_pet(9, "fox", "Лис", 1))[0]
    await env.db.set_bot_state(
        "pet_room:9", '{"owned":["scarf","halo"],"equipped":{"accessory":"scarf","decor":"scarf"}}',
    )

    async def read(uid=8, target=9):
        return json.loads((await profile(Request(env, uid=uid, target=str(target)))).text)

    expected = {"name": "Лис", "species": "fox", "level": 1, "equipped": {"accessory": "scarf"}}
    assert (await read())["pet"] == expected
    assert "pet" not in await read(target=7)
    await env.db.update_profile(9, "profile_private", 1)
    assert "pet" not in await read()
    assert (await read(uid=9))["pet"] == expected
    assert await set_fields(env.db, 9, {"avatar": True})
    assert (await read())["pet"] == expected
    await env.db.set_bot_state("ban_reset:9", '{"active":true}')
    assert "pet" not in await read()
    await env.db.set_bot_state("ban_reset:9", '{}')
    await env.db.execute("UPDATE feature_flags SET enabled=0 WHERE key='tamagotchi'")
    assert "pet" not in await read()
