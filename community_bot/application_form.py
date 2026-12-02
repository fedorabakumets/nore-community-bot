"""Validation for profile city names."""


def validate_city(value: object) -> str:
    """Basic input hygiene; existence is checked by city_lookup before saving."""
    error = 'Напиши название города (2–100 символов), затем выбери его из подсказок.'
    if not isinstance(value, str):
        raise ValueError(error)
    city = ' '.join(value.split())
    if (not 2 <= len(city) <= 100
            or sum(char.isalpha() for char in city) < 2
            or any(not (char.isalpha() or char.isdigit() or char in " -'’.(),") for char in city)
            or any(ch.isalpha() and ch * 5 in city.casefold() for ch in city.casefold())):
        raise ValueError(error)
    return city
