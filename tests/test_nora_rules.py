from community_bot.routers.nora import _rules_html_chapters, build_rules_rich


def test_rules_rich_structure():
    rich = build_rules_rich("https://t.me/nora_community_bot")
    blocks = rich.model_dump(exclude_none=True)["blocks"]
    assert blocks[0]["type"] == "heading"
    assert blocks[0]["size"] == 1
    assert blocks[0]["text"] == "СВОД ПРАВИЛ НОРЫ"
    assert len([block for block in blocks if block["type"] == "heading"]) == 6
    sections = [block for block in blocks if block["type"] == "details"]
    assert len(sections) == 16
    first = sections[0]["blocks"]
    assert first[1]["text"][0]["text"] == "1.1.1."
    assert any("Участник Норы" in str(block) for block in blocks if block["type"] == "paragraph")
    assert any("☛ Санкция" in str(block) for block in sections[2]["blocks"])
    assert blocks[-1]["type"] == "buttons"


def test_rules_plain_fallback_keeps_all_clauses():
    chunks = list(_rules_html_chapters())
    assert all(len(chunk) <= 3500 for chunk in chunks)
    text = "\n".join(chunks)
    assert "<b>1.1.1.</b>" in text
    assert "<i>☛ Санкция" in text
    assert "<b>5.3.2.</b>" in text
