import shutil

import pytest

from community_bot import dot_api
from community_bot.database import Database


@pytest.mark.asyncio
async def test_dot_replay_and_invalid_end():
    if not (shutil.which("deno") or shutil.which("node")):
        pytest.skip("JavaScript runtime not installed")
    assert await dot_api.replay(42, 166, [0]) == {"cookies":0,"passed":0,"ticks":166}
    with pytest.raises(ValueError):
        await dot_api.replay(42, 1, [0])


@pytest.mark.asyncio
async def test_dot_record_is_single_use_and_does_not_touch_wallet(tmp_path, monkeypatch):
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    await db.ensure_user(101, "dot_test", "DOT Test")
    before = (await db.get_user(101))["cookies"]
    await db.ensure_user(102, "leader", "Leader")
    await db.execute("INSERT INTO mini_dot_records VALUES(?,?,?,?)", (102, 10, 11, 99))
    async def fake_replay(seed, ticks, flaps):
        return {"cookies": 4, "passed": 5, "ticks": ticks}
    monkeypatch.setattr(dot_api, "replay", fake_replay)
    ticket = await dot_api.issue(db, 101, now=100)
    payload = {"token": ticket["token"], "ticks": 120, "flaps": [0]}
    await db.set_bot_state("likes_sent_day:101", "used")
    await db.set_bot_state("nora_ai_daily:101", "keep")
    assert (await dot_api.finish(db, 101, payload, now=102))["new_record"]
    assert await db.get_bot_state("likes_sent_day:101") is None
    assert await db.get_bot_state("nora_ai_daily:101") == "keep"
    await db.set_bot_state("likes_sent_day:101", "new")
    assert (await dot_api.finish(db, 101, payload, now=103))["reward"] == 0
    assert await db.get_bot_state("likes_sent_day:101") == "new"
    row = await db.fetchone("SELECT * FROM mini_dot_records WHERE user_id=101")
    assert (row["cookies"], row["passed"], row["achieved_at"]) == (4, 5, 102)
    assert (await db.get_user(101))["cookies"] == before
    with pytest.raises(ValueError):
        await dot_api.finish(db, 102, payload, now=104)


@pytest.mark.asyncio
async def test_dot_world_record_rewards_without_daily_limit_and_preserves_existing(tmp_path, monkeypatch):
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    for uid in (101, 102):
        await db.ensure_user(uid, f"user{uid}", f"User {uid}")
    await db.execute("INSERT INTO mini_dot_records VALUES(?,?,?,?)", (102, 10, 12, 99))
    before = (await db.get_user(101))["cookies"]
    score = 10

    async def fake_replay(seed, ticks, flaps):
        return {"cookies": score, "passed": score + 1, "ticks": ticks}

    monkeypatch.setattr(dot_api, "replay", fake_replay)

    async def play(value, now):
        nonlocal score
        score = value
        ticket = await dot_api.issue(db, 101, now=now-2)
        payload = {"token": ticket["token"], "ticks": 120, "flaps": [0]}
        result = await dot_api.finish(db, 101, payload, now=now)
        assert await dot_api.finish(db, 101, payload, now=now+0.1) == result
        return result

    assert (await play(10, 100))["reward"] == 0
    assert (await play(11, 110))["reward"] == 11
    assert (await play(12, 120))["reward"] == 12
    third = await play(13, 130)
    assert third["world_record"] and not third["limit_reached"] and third["reward"] == 13
    assert (await play(13, 140))["reward"] == 0
    assert (await play(14, 150))["reward"] == 14
    assert (await play(15, 160))["reward"] == 15
    assert (await db.get_user(101))["cookies"] == before + 65
    old = await db.fetchone("SELECT cookies,passed FROM mini_dot_records WHERE user_id=102")
    assert (old["cookies"], old["passed"]) == (10, 12)
    latest = await db.fetchone("SELECT cookies FROM mini_dot_records WHERE user_id=101")
    assert latest["cookies"] == 15
    tx = await db.fetchone("SELECT COUNT(*) n FROM transactions WHERE user_id=101 AND kind='dot_record'")
    assert tx["n"] == 5


@pytest.mark.asyncio
async def test_dot_currency_shop_is_separate_persistent_and_idempotent(tmp_path, monkeypatch):
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    await db.ensure_user(101, "dot_test", "DOT Test")
    await db.ensure_user(102, "leader", "Leader")
    await db.execute("INSERT INTO mini_dot_records VALUES(?,?,?,?)", (102, 9999, 9999, 99))
    before = (await db.get_user(101))["cookies"]

    async def fake_replay(seed, ticks, flaps):
        return {"cookies": 500, "passed": 501, "ticks": ticks}

    monkeypatch.setattr(dot_api, "replay", fake_replay)
    assert (await dot_api.shop(db, 101))["balance"] == 0
    for now in (100, 110):
        ticket = await dot_api.issue(db, 101, now=now-2)
        body = {"token": ticket["token"], "ticks": 120, "flaps": [0]}
        result = await dot_api.finish(db, 101, body, now=now)
        assert result["dot_earned"] == 500 and result["reward"] == 0
        assert await dot_api.finish(db, 101, body, now=now+1) == result
    assert (await dot_api.shop(db, 101))["balance"] == 1000
    with pytest.raises(ValueError):
        await dot_api.shop(db, 101, "equip", "mint")
    bought = await dot_api.shop(db, 101, "buy", "mint")
    assert bought["balance"] == 0 and bought["equipped"] == "mint"
    assert bought["owned"] == ["red", "mint"]
    assert await dot_api.shop(db, 101, "buy", "mint") == bought
    with pytest.raises(ValueError):
        await dot_api.shop(db, 101, "buy", "ice")
    assert (await dot_api.shop(db, 101, "equip", "red"))["equipped"] == "red"
    assert (await dot_api.shop(db, 101, "equip", "mint"))["equipped"] == "mint"
    assert (await dot_api.shop(db, 102))["owned"] == ["red"]
    assert (await db.get_user(101))["cookies"] == before


@pytest.mark.asyncio
async def test_owner_dot_grant_only_once(tmp_path):
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    for uid in (101, 102):
        await db.ensure_user(uid, f"user{uid}", f"User {uid}")
    before = (await db.get_user(101))["cookies"]
    assert not await dot_api.grant_owner_dot_cookies(db, 102, 101)
    assert await dot_api.grant_owner_dot_cookies(db, 101, 101)
    assert not await dot_api.grant_owner_dot_cookies(db, 101, 101)
    assert (await dot_api.shop(db, 101))["balance"] == 4000
    assert (await dot_api.shop(db, 102))["balance"] == 0
    assert (await db.get_user(101))["cookies"] == before


@pytest.mark.asyncio
async def test_dot_second_life_purchase_and_revive(tmp_path):
    if not (shutil.which("deno") or shutil.which("node")):
        pytest.skip("JavaScript runtime not installed")
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    await db.ensure_user(101, "dot_test", "DOT Test")
    await db.ensure_user(102, "other", "Other")
    await db.execute("INSERT INTO mini_dot_wallet(user_id,balance) VALUES(?,?)", (101, 3000))
    purchase = "second-life-test-001"
    state = await dot_api.shop(db, 101, "buy_life", purchase_id=purchase)
    assert state["lives"] == 1 and state["balance"] == 1500
    assert await dot_api.shop(db, 101, "buy_life", purchase_id=purchase) == state
    ticket = await dot_api.issue(db, 101, now=100)
    await db.execute("UPDATE mini_dot_sessions SET seed=42 WHERE token=?", (ticket["token"],))
    crash = {"token": ticket["token"], "ticks": 166, "flaps": [0]}
    with pytest.raises(ValueError):
        await dot_api.revive(db, 102, crash, now=103)
    with pytest.raises(ValueError):
        await dot_api.revive(db, 101, {**crash, "ticks": 1}, now=103)
    assert (await dot_api.shop(db, 101))["lives"] == 1
    assert (await dot_api.revive(db, 101, crash, now=103))["lives"] == 0
    assert (await dot_api.revive(db, 101, crash, now=104))["lives"] == 0
    with pytest.raises(ValueError):
        await dot_api.finish(db, 101, {**crash, "ticks": 167, "revive_tick": 165}, now=105)
    continued = {**crash, "ticks": 347, "flaps": [0, 166], "revive_tick": 166}
    result = await dot_api.finish(db, 101, continued, now=106)
    assert await dot_api.finish(db, 101, continued, now=107) == result
    assert (await dot_api.shop(db, 101))["lives"] == 0
    with pytest.raises(ValueError):
        await dot_api.revive(db, 101, crash, now=108)



@pytest.mark.asyncio
async def test_dot_shop_accepts_nora_cookies_atomically(tmp_path):
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    await db.ensure_user(101, "dot_test", "DOT Test")
    await db.execute("UPDATE users SET cookies=250 WHERE user_id=?", (101,))
    state = await dot_api.shop(db, 101, "buy", "mint", currency="cookies")
    assert state["cookie_balance"] == 150 and state["balance"] == 0
    assert state["cookie_prices"]["mint"] == 100 and state["cookie_life_price"] == 150
    assert await dot_api.shop(db, 101, "buy", "mint", currency="cookies") == state
    purchase = "cookie-life-test-001"
    state = await dot_api.shop(db, 101, "buy_life", purchase_id=purchase, currency="cookies")
    assert state["cookie_balance"] == 0 and state["lives"] == 1
    assert await dot_api.shop(db, 101, "buy_life", purchase_id=purchase, currency="cookies") == state
    with pytest.raises(ValueError):
        await dot_api.shop(db, 101, "buy_life", purchase_id="cookie-life-test-002", currency="cookies")
    with pytest.raises(ValueError):
        await dot_api.shop(db, 101, "buy", "ice", currency="invalid")
    assert await dot_api.shop(db, 101) == state
    rows = await db.fetchall("SELECT amount FROM transactions WHERE user_id=? AND kind='dot_shop' ORDER BY id", (101,))
    assert [row["amount"] for row in rows] == [-100, -150]


@pytest.mark.asyncio
async def test_dot_v3_second_life_replay(tmp_path):
    if not (shutil.which("deno") or shutil.which("node")):
        pytest.skip("JavaScript runtime not installed")
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    await db.ensure_user(101, "dot_test", "DOT Test")
    await db.execute("INSERT INTO mini_dot_lives(user_id,balance) VALUES(?,?)", (101, 1))
    ticket = await dot_api.issue(db, 101, now=100, rules=3)
    assert ticket["token"].startswith(dot_api.RULES_V3_PREFIX)
    await db.execute("UPDATE mini_dot_sessions SET seed=42 WHERE token=?", (ticket["token"],))
    crash = {"token": ticket["token"], "ticks": 166, "flaps": [0]}
    with pytest.raises(ValueError):
        await dot_api.revive(db, 101, {**crash, "ticks": 1}, now=103)
    assert (await dot_api.revive(db, 101, crash, now=103))["lives"] == 0
    assert (await dot_api.revive(db, 101, crash, now=104))["lives"] == 0
    continued = {**crash, "ticks": 378, "flaps": [0,187,277], "revive_tick": 166}
    result = await dot_api.finish(db, 101, continued, now=110)
    assert result["dot_earned"] == 0
    assert await dot_api.finish(db, 101, continued, now=111) == result


@pytest.mark.asyncio
async def test_dot_v2_ticket_replay(tmp_path):
    if not (shutil.which("deno") or shutil.which("node")):
        pytest.skip("JavaScript runtime not installed")
    db = Database(tmp_path / "dot.sqlite")
    await db.initialize()
    await db.ensure_user(101, "dot_test", "DOT Test")
    ticket = await dot_api.issue(db, 101, now=100, rules=2)
    assert ticket["rules"] == 2 and len(ticket["token"]) == 32
    assert ticket["token"].startswith(dot_api.RULES_V2_PREFIX)
    await db.execute("UPDATE mini_dot_sessions SET seed=42 WHERE token=?", (ticket["token"],))
    result = await dot_api.finish(db, 101, {"token": ticket["token"], "ticks": 166, "flaps": [0]}, now=103)
    assert result["dot_earned"] == 0


@pytest.mark.asyncio
async def test_fairness_release_reset_and_gift(tmp_path):
    db = Database(tmp_path / "fairness.sqlite")
    await db.initialize()
    await db.ensure_user(101, "gift", "Gift")
    before = (await db.get_user(101))["cookies"]
    await db.execute("INSERT INTO mini_dot_records VALUES(101,9,10,99)")
    await db.execute("INSERT INTO mini_dot_wallet(user_id,balance,equipped) VALUES(101,777,'red')")
    await db.set_bot_state("likes_sent_day:101", "test")
    await db.set_bot_state("likes_received:101", "7")
    await db.execute("INSERT INTO mini_dot_reward_results VALUES('old',101,10,1,0,90)")
    assert await dot_api.fairness_reset_once(db, now=100)
    assert not await db.fetchone("SELECT * FROM mini_dot_records")
    assert await db.fetchone("SELECT * FROM mini_dot_records_before_fairness_20261125")
    assert await db.get_bot_state("likes_sent_day:101") is None
    assert await db.get_bot_state("likes_received:101") == "7"
    assert await db.fetchone("SELECT * FROM mini_dot_reward_results WHERE token='old'")
    state = await dot_api.shop(db, 101)
    assert state["equipped"] == "heart" and state["balance"] == 777
    assert "heart" in state["owned"] and state["prices"]["heart"] == 0
    assert (await db.get_user(101))["cookies"] == before
    await dot_api.shop(db, 101, "equip", "red")
    assert (await dot_api.shop(db, 101))["equipped"] == "red"
    await db.execute("INSERT INTO mini_dot_records VALUES(101,20,21,110)")
    assert not await dot_api.fairness_reset_once(db, now=120)
    assert await db.fetchone("SELECT * FROM mini_dot_records WHERE cookies=20")


def test_dot_v4_ticket_prefix():
    assert dot_api.ticket_rules("DOTv4_" + "x" * 26) == 4
    assert dot_api.ticket_rules("DOTv3_" + "x" * 26) == 3


@pytest.mark.asyncio
async def test_dot_v4_replay_initial_flight():
    assert await dot_api.replay(42, 166, [0], rules=4) == {"cookies": 0, "passed": 0, "ticks": 166}


@pytest.mark.asyncio
async def test_dot_v5_ticket_and_replay(tmp_path):
    assert dot_api.ticket_rules("DOTv5_" + "x" * 26) == 5
    assert await dot_api.replay(42, 166, [0], rules=5) == {"cookies": 0, "passed": 0, "ticks": 166}


def test_dot_v6_move_validation():
    token = "DOTv6_" + "x" * 26
    assert dot_api.ticket_rules(token) == 6
    assert dot_api.validate_moves({"moves": [[3, 180], [5, 200]]}, token, 10) == [[3, 180], [5, 200]]
    for moves in ([[3, 12]], [[3, 348]], [[3, 180], [3, 190]], [[10, 180]]):
        with pytest.raises(ValueError):
            dot_api.validate_moves({"moves": moves}, token, 10)
    assert dot_api.flight_hash([0], [[3, 180]]) != dot_api.flight_hash([0], [[3, 181]])


@pytest.mark.asyncio
async def test_dot_v6_replay_initial_flight():
    assert await dot_api.replay(42, 166, [0], rules=6, moves=[]) == {"cookies": 0, "passed": 0, "ticks": 166}
    with pytest.raises(ValueError):
        await dot_api.replay(42, 166, [0], rules=6, moves=[[10, 180]])


def test_dot_v7_move_validation():
    token = "DOTv7_" + "x" * 26
    assert dot_api.ticket_rules(token) == 7
    assert dot_api.validate_moves({"moves": [[3, 180, 405], [5, 200, 300]]}, token, 10) == [[3, 180, 405], [5, 200, 300]]
    for moves in ([[3, 180]], [[3, 180, 12]], [[3, 180, 488]], [[3, 180, 405], [3, 190, 405]]):
        with pytest.raises(ValueError):
            dot_api.validate_moves({"moves": moves}, token, 10)


@pytest.mark.asyncio
async def test_dot_v7_replay_initial_flight():
    assert await dot_api.replay(42, 166, [0], rules=7, moves=[]) == {"cookies": 0, "passed": 0, "ticks": 166}


def test_dot_v8_move_validation():
    token = "DOTv8_" + "x" * 26
    assert dot_api.ticket_rules(token) == 8
    assert dot_api.validate_moves({"moves": [[3, 180, 405]]}, token, 10) == [[3, 180, 405]]
    with pytest.raises(ValueError):
        dot_api.validate_moves({"moves": [[3, 180]]}, token, 10)


@pytest.mark.asyncio
async def test_dot_v8_replay_initial_flight():
    assert await dot_api.replay(42, 166, [0], rules=8, moves=[]) == {"cookies": 0, "passed": 0, "ticks": 166}


def test_dot_v9_move_validation():
    token = "DOTv9_" + "x" * 26
    assert dot_api.ticket_rules(token) == 9
    assert dot_api.validate_moves({"moves": [[3, 180, 405]]}, token, 10) == [[3, 180, 405]]


@pytest.mark.asyncio
async def test_dot_v9_replay_initial_flight():
    assert await dot_api.replay(42, 166, [0], rules=9, moves=[]) == {"cookies": 0, "passed": 0, "ticks": 166}
