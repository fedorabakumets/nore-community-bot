from types import SimpleNamespace
from unittest.mock import AsyncMock

from community_bot import poker_dec26 as poker


def fake_sticker(emoji, emoji_id):
    return SimpleNamespace(emoji=emoji, custom_emoji_id=emoji_id)


def fake_bot(*stickers):
    return SimpleNamespace(
        get_sticker_set=AsyncMock(return_value=SimpleNamespace(
            sticker_type="custom_emoji", name="nora_emoji", stickers=stickers,
        )),
        edit_message_text=AsyncMock(),
    )


async def test_logo_and_cookies_preserve_post_blocks():
    bot = fake_bot(fake_sticker("🅾️", "123"), fake_sticker("🍪", "456"))
    emojis = await poker.post_emojis(bot)
    plain = poker.post_content(12).blocks
    branded = poker.post_content(12, emojis).blocks
    assert [block.type for block in plain] == [block.type for block in branded]
    assert branded[0].text[0].custom_emoji_id == "123"
    assert branded[1].text[-1].text[1].custom_emoji_id == "456"
    assert branded[2].photo.media.path == plain[2].photo.media.path
    assert branded[3] == plain[3]
    assert branded[4].summary == plain[4].summary
    assert [
        part.custom_emoji_id for block in branded[4].blocks if isinstance(block.text, list)
        for part in block.text if not isinstance(part, str)
    ] == ["456", "456", "456"]


async def test_unknown_or_ambiguous_pack_emoji_is_not_guessed():
    assert await poker.post_emojis(fake_bot(fake_sticker("🍪", "5"))) is None
    assert await poker.post_emojis(fake_bot(
        fake_sticker("🅾️", "1"), fake_sticker("⭕", "2"), fake_sticker("🍪", "3"),
    )) is None


async def test_refresh_updates_existing_post_once_even_if_count_is_unchanged():
    bot = fake_bot(fake_sticker("⭕", "123"), fake_sticker("🍪", "456"))
    state = {poker.POST_KEY + ":count": "12"}

    async def save(key, val):
        state[key] = val

    db = SimpleNamespace(
        fetchone=AsyncMock(return_value={"n": 12}),
        get_bot_state=AsyncMock(side_effect=state.get),
        set_bot_state=AsyncMock(side_effect=save),
    )
    await poker.refresh(db, bot, "-10012345:36")
    await poker.refresh(db, bot, "-10012345:36")
    bot.edit_message_text.assert_awaited_once()
    request = bot.edit_message_text.await_args.kwargs
    assert (request["chat_id"], request["message_id"]) == (-10012345, 36)
    assert request["reply_markup"] == poker.keyboard()
    assert request["rich_message"].blocks[3].buttons[0].text == "ЗАРЕГИСТРИРОВАТЬСЯ (12)"
