import pytest

from koshiyam_scrapers.matcher import IngredientMatcher


def test_plain_filo_requires_the_verified_source_identity_and_label():
    matcher = IngredientMatcher()
    scope = {"chain": "kaufland", "source": "kzp_open_data", "code": "20770301"}
    name = "София Мел финни кори 470г"
    matched = matcher.match(name.upper(), **scope)
    assert matched is not None and matched.ingredient.id == "filo_pastry"
    assert matched.ingredient.allergens == ("gluten",)
    assert matcher.match(name) is None
    for field in scope:
        assert matcher.match(name, **{**scope, field: "another"}) is None
    for variant in ("София Мел финни кори 500г", name + " със сладък пълнеж", "plain wheat filo sheets"):
        assert matcher.match(variant, **scope) is None


@pytest.mark.parametrize("name", ["Мляна канела", "канелена захар", "Печиво с мляна канела", "ground cinnamon"])
def test_cinnamon_stays_unpriced_until_a_packaged_product_is_reviewed(name):
    match = IngredientMatcher().match(name, chain="kaufland", source="kzp_open_data", code="03900536")
    assert match is None or match.ingredient.id != "cinnamon"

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
        ("Телешко мляно месо 500 г", "beef_mince"),
        ("Fragedo Пилешко горно бутче обезкостено, без кожа", "chicken_legs"),
        ("ЗОРА Яйца подово отглеждани кокошки", "eggs"),
        ("Ябълки Златна превъзходна", "apples"),
        ("Rio Mare Риба тон консерва 160 г", "tuna_canned"),
        ("Бисер олио слънчогледово 1 л", "sunflower_oil"),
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
        "HATCHIMALS Излюпващо се яйце изненада",
        "ZURU Яйце изненада Rainbocorns Puppycorn",
        "Райска ябълка",
        "Райски ябълки",
        "Finish Сол за съдомиялна",
        "SILVERCREST Електрическа мелничка за сол и пипер",
        "Gerber Пауч ябълка и праскова 6+ мес.",
        "Риба тон филе от свежата витрина",
        "Суши поп-ъп сьомга, крема сирене",
        "NEGRO Разбит хайвер със сьомга от свежата витрина",
        "Philadelphia Крем сирене",
        "President Сирене Бри",
        "DeliQ Сирене с черен чесън",
        "Castello Меко сирене с трюфели",
        "Зелени маслини с чушка и бадем",
        "САМИ-М Пръчици с кашкавал замразени",
        "Брей! Салата Боб с лютеница от свежата витрина",
        "EAT GOOD Киноа, нахут и печени зеленчуци",
        "Veggie Terra Печена капия",
        "Суха паста какао",
        "SERENA Сушени плодове портокали или лимони",
        "Hit&CleanПрепарат за съдове Ябълка,500мл",
        "BebelanМеню спагети пиле/сирена 8+м220гр",
        "Gerber BIO Зеленч.,Пуйка,Домат 6м+,190g",
        "Слънчо Пюре спанак с ориз 4+ 190г",
        "Слънчо Kаша царев.-ор.банан,праск.4+200г",
        "Картофи сладки кг",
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


@pytest.mark.parametrize("label", [
    "Пшеничен грис", "Грис СОФИЯ МЕЛ 500 гр.", "Десерт грис с мляко", "Грис от ориз 250 г",
    "Царевичен грис за качамак Fiorre 450 г", "Царевично брашно Фино Arriva 500 гр",
    "Оризово брашно 500 г", "Брашно без глутен 500 г",
])
def test_unverified_cereals_do_not_become_physical_store_offers(label):
    assert matcher.match(label, chain="kaufland", source="kzp_open_data", code="unknown") is None


@pytest.mark.parametrize(("chain", "code", "name"), [
    ("kaufland", "09700203", "Гъби печурка кг"),
    ("cba", "84004", "ГЪБИ ПЕЧУРКА БЯЛА КГ"),
    ("cba", "89004", "ГЪБИ ПЕЧУРКА БЯЛА КГ"),
    ("kome", "019272", "гъби печурка кг"),
])
def test_verified_mushroom_kilogram_labels_are_source_bound(chain, code, name):
    assert matcher.match(name, chain=chain, source="kzp_open_data", code=code).ingredient.id == "mushrooms"
    assert matcher.match(name, chain=chain, source="scraper", code=code) is None
    assert matcher.match(name, chain=chain, source="kzp_open_data", code="other") is None
    assert matcher.match("мариновани " + name, chain=chain, source="kzp_open_data", code=code) is None
    assert matcher.match("Бели печурки 500 г").ingredient.id == "mushrooms"


@pytest.mark.parametrize("label", [
    "BIO пюре HIPP морков, картоф, дива сьомга 190гр",
    "Plasmon Пюре зел,паста,риба тон200гр,7м+",
    "Pasta tuna purée 200g",
])
@pytest.mark.parametrize("prior", ["manual", "ai"])
def test_mixed_fish_puree_is_never_a_plain_ingredient(label, prior):
    from datetime import date
    from decimal import Decimal

    from koshiyam_scrapers.models import RawOffer
    from koshiyam_scrapers.pipeline import build_batch

    assert matcher.match(label) is None
    offer = RawOffer("billa", "kzp_open_data", "known", label, Decimal("1.95"), None, date.today(), None)
    batch = build_batch([offer], matcher, {"known": ("pasta", 0.2, "kg", prior)})
    assert not batch.products and not batch.prices
