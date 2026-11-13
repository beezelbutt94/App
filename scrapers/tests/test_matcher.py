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
        # Ready-to-eat deli products have their own ingredients (composed meals), never raw meat or onions.
        ("Смядовска луканка", "lukanka"),           # "лук" must not match "луканка"
        ("*Салам ЕЛКО Сервилат Московски вак.кг", "salami"),
        ("*Кренвирш Леки пак.кг", "frankfurters"),
        ("~1,3КГ ШУНКА ТИП ЧЕШКА MCH", "ham"),
        ("*ЛЮТЕНИЦА PHILICON ТРАКИЙСКА 600 ГР ТО БУРКАН", "lutenitsa"),
        ("Маслини зелени без костилка 200 г", "olives"),
    ],
)
def test_matches(name, expected):
    match = matcher.match(name)
    assert match is not None, name
    assert match.ingredient.id == expected


@pytest.mark.parametrize(
    "name",
    [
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


def test_chili_and_blue_cheese_are_not_the_staples():
    # Production, 1 Nov: these were mapped to sweet peppers and white brine cheese.
    m = IngredientMatcher()
    for name in ("Чушки чили", "Люти чушки", "Синьо сирене от свежата витрина", "Сирене с плесен", "Моцарела сирене"):
        assert m.match(name) is None or m.match(name).ingredient.id not in ("peppers", "white_cheese"), name
    assert m.match("Червени чушки").ingredient.id == "peppers"
    assert m.match("Бели чушки").ingredient.id == "peppers"
    assert m.match("КИСЕЛОВО Сирене от краве мляко").ingredient.id == "white_cheese"


def test_juice_exclusion_does_not_reject_longer_unrelated_word():
    # "сок" is a complete word, not a stem: do not reject a brand/name prefix.
    match = matcher.match("Соколов домати на кг")
    assert match is not None
    assert match.ingredient.id == "tomatoes"
    assert matcher.match("Доматен сок 1л") is None

