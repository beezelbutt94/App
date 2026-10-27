import pytest

from koshiyam_scrapers.matcher import IngredientMatcher

matcher = IngredientMatcher()


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Pork Minced Meat 1kg", "pork_mince"),
        ("Mince Pork 1000g", "pork_mince"),
        ("Свинска кайма 1000г", "pork_mince"),
        ("~1.5КГ.КАЙМА СМЕС 60СВ./40ТЕЛ.", "mixed_mince"),
        ("Жълт лук кг", "onions"),
        ("Кашкавал от краве мляко БДС 400g", "kashkaval"),
        ("Polinna Kaшкавал от краве мляко", "kashkaval"),  # Latin "a" inside a Cyrillic word
        ("1Л ПРЯСНО МЛЯКО 3,6% LBB", "milk"),
        ("1Л МАСЛИНОВО МАСЛО MONINI EV", "olive_oil"),
        ("250Г КРАВЕ МАСЛО САЯНА", "butter"),
        ("400Г ДОМАТИ БЕЛ.КУБЧ PHILICON", "canned_tomatoes"),
        ("Домати на клонка на кг", "tomatoes"),
        ("1КГ БОБ ARO ДРЕБЕН", "dry_beans"),
        ("Прясна мая 42г", "fresh_yeast"),
        ("Брашно тип 500 1кг", "flour"),
    ],
)
def test_matches(name, expected):
    match = matcher.match(name)
    assert match is not None, name
    assert match.ingredient.id == expected


@pytest.mark.parametrize(
    "name",
    [
        "Смядовска луканка",          # "лук" must not match "луканка"
        "0.75Л МЕРЛО СОЛИТЕР",        # wine, not salt
        "Картофен чипс 150г",         # processed derivative
        "Ябълков сок 1л",
        "Colgate паста за зъб",
        "Триъгълна баница със сирене",
        "Bonduelle Ч.боб,850ml,OHT480g",  # canned, drained weight
    ],
)
def test_rejects(name):
    assert matcher.match(name) is None
