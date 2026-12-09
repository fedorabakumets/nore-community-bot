from types import SimpleNamespace
from unittest.mock import AsyncMock

from community_bot import poker_post_button as button


async def test_exact_markup_only_once(monkeypatch):
    monkeypatch.setattr(button, "is_production", lambda: True)
    state = {button.STATE: "done"}

    async def put(key, value):
        state[key] = value

    db = SimpleNamespace(get_bot_state=AsyncMock(side_effect=state.get), set_bot_state=AsyncMock(side_effect=put))
    channel = SimpleNamespace(type="channel", linked_chat_id=-1002, id=-1001)
    bot = SimpleNamespace(get_chat=AsyncMock(return_value=channel),
                          edit_message_reply_markup=AsyncMock())
    await button.run(db, SimpleNamespace(community_chat_id=-1003), bot)
    bot.edit_message_reply_markup.assert_not_called()
    for _ in range(2):
        await button.run(db, SimpleNamespace(community_chat_id=-1002), bot)
    bot.edit_message_reply_markup.assert_awaited_once()
    request = bot.edit_message_reply_markup.await_args.kwargs
    assert (request["chat_id"], request["message_id"]) == (-1001, 37)
    assert set(request) == {"chat_id", "message_id", "reply_markup"}
    assert request["reply_markup"].inline_keyboard[0][0].url == button.APP
    assert request["reply_markup"].inline_keyboard[0][0].text == "НОРА"
    assert request["reply_markup"].inline_keyboard[0][0].style == "danger"
    assert state[button.STATE] == "red"
