from community_bot.profile_fields import app_profile_ready, profile_age
from community_bot.profile_fill import profile_is_complete


def test_minimal_profile_is_ready_without_photo_bio_or_chat_approval():
    user = {"profile_name": "Нора", "age": 23, "city": "Санкт-Петербург"}
    assert app_profile_ready(user)
    assert profile_age(user) == 23
    assert not profile_is_complete(user)


def test_minimal_registration_requires_all_three_fields():
    user = {"profile_name": "Нора", "age": 23, "city": "Санкт-Петербург"}
    for key in user:
        assert not app_profile_ready({**user, key: None})
    for invalid in (13, 121, True, "23"):
        assert not app_profile_ready({**user, "age": invalid})


def test_existing_birth_date_is_preserved_and_takes_precedence():
    user = {"profile_name": "Нора", "age": 14, "birth_date": "2000-01-01",
            "city": "Санкт-Петербург"}
    assert app_profile_ready(user)
    assert profile_age(user) > 18
