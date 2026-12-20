from decimal import Decimal

import pytest

from koshiyam_scrapers.normalize import assess_quality, parse_pack_size, parse_price


@pytest.mark.parametrize(
    ("name", "hint", "expected"),
    [
        ("Pork Minced Meat 1kg", None, (1.0, "kg")),
        ("Mince Pork 1000g", None, (1.0, "kg")),
        ("500ГР ПЪЛНОЗ. СПАГЕТИ MELISSA", None, (0.5, "kg")),
        ("1Л ПРЯСНО МЛЯКО 3,6% LBB", None, (1.0, "l")),
        ("700МЛ ЯБЪЛКОВ ОЦЕТ", None, (0.7, "l")),
        ("Пр.цяло пиле без вътрешн., ок.1,4кг", None, (1.0, "kg")),  # variable weight: priced per kg
        ("10БР ЯЙЦА РАЗМЕР M MC", None, (10.0, "pc")),
        ("10Х1КГ БЯЛА КРИСТ.ЗАХАР", None, (10.0, "kg")),
        ("4 x 125 г кисело мляко", None, (0.5, "kg")),
        ("Ябълки, червени, български на кг", None, (1.0, "kg")),
        ("Жълт лук", "кг", (1.0, "kg")),
        ("Нар", "бр.", (1.0, "pc")),
    ],
)
def test_parse_pack_size(name, hint, expected):
    size = parse_pack_size(name, hint)
    assert size is not None
    assert (size.quantity, size.unit) == expected


def test_parse_pack_size_unknown():
    assert parse_pack_size("Кисело мляко 3,6%") is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("2,79", Decimal("2.79")), ("0,33 €", Decimal("0.33")), ("1.56", Decimal("1.56")),
     ("0", None), ("", None), (None, None), ("1,234.50", Decimal("1234.50"))],
)
def test_parse_price(raw, expected):
    assert parse_price(raw) == expected


def test_quality_flags_imitation_and_vegetable_fat():
    assert assess_quality("Имитиращ продукт тип кашкавал").is_low
    assert assess_quality("Сирене с растителни мазнини 400г").is_low
    assert assess_quality("Кайма от МДМ 500г").is_low


def test_quality_keeps_regular_products():
    q = assess_quality("Краве сирене БДС 400г")
    assert not q.is_low and q.score == 85  # base 70 + БДС bonus


def test_purchase_limit_is_not_a_pack_size():
    size = parse_pack_size("Свинска плешка без кост до 5 кг на покупка", "кг")
    assert size is not None and (size.quantity, size.unit) == (1.0, "kg")


@pytest.mark.parametrize("name", ["Пилешко филе около 2кг", "AMETA Прясно цяло пиле, ок.1,4 кг", "~10КГ.ПИЛЕШКО ФИЛЕ ОХЛ."])
def test_variable_weight_items_are_priced_per_kg(name):
    size = parse_pack_size(name)
    assert size is not None and (size.quantity, size.unit) == (1.0, "kg")


def test_quality_additives_brand_tiers_and_premium_markers():
    from koshiyam_scrapers.quality import BASE_SCORE

    plain = assess_quality("Кисело мляко 400г")
    assert plain.score == BASE_SCORE and not plain.is_low
    assert assess_quality("Кисело мляко БДС 3,6% 400г").score > plain.score
    assert assess_quality("1КГ БОБ ARO ДРЕБЕН").score < plain.score  # economy line
    nitrite = assess_quality("Шунка", ingredients="свинско месо, вода, сол, E250, E451, E621")
    assert nitrite.score < plain.score - 25 and "E250" in nitrite.reason
    assert assess_quality("Вафла с хидрогенирани мазнини").is_low
    assert assess_quality("Аронов сок").score == BASE_SCORE  # "aro" only as a whole word


def test_goods_sold_by_weight_are_loose():
    # Per-kg prices, counter goods and variable-weight items ("~3КГ", "ок. 0,660 кг", priced per kg) are bought by
    # the weight the menu needs; fixed packs are not.
    for name, hint in [("Картофи, четкани на кг", None), ("Бели чушки", "кг"), ("кашкавал от краве мляко Саяна кг", None),
                       ("КАШКАВАЛ ОТ КРАВЕ МЛЯКО НАБОРЪ НАСИПЕН Б-Я", None), ("Наборъ Кашкавал от свежата витрина", None),
                       ("Пилешко бутче до 5 кг на покупка", "кг"), ("Прясно пилешко бутче ок. 0,660 кг", None),
                       ("~3КГ КАЙМА СМЕС 60/40 ЗАМ", None), ("~10КГ КАРТОФИ 50/70", None)]:
        size = parse_pack_size(name, hint)
        assert size is not None and size.loose and size.quantity == 1.0, name
    for name in ("СИРЕНЕ КРАВЕ ВЕРЕЯ 700 ГР ВАКУУМ", "1КГ ОРИЗ БИСЕРЕН MC", "6БР ЯЙЦА РАЗМЕР L MC"):
        size = parse_pack_size(name)
        assert size is not None and not size.loose, name

def test_retailer_price_unit_overrides_bulk_title():
    loose = parse_pack_size("10КГ КАРТОФИ 50/70", "кг")
    assert loose is not None and loose.loose and loose.quantity == 1.0 and loose.unit == "kg"
    packaged = parse_pack_size("10КГ КАРТОФИ 50/70", "бр.")
    assert packaged is not None and not packaged.loose and packaged.quantity == 10.0
    no_hint = parse_pack_size("10КГ КАРТОФИ 50/70")
    assert no_hint is not None and not no_hint.loose and no_hint.quantity == 10.0



@pytest.mark.parametrize(
    ("name", "hint", "quantity", "unit", "loose"),
    [
        ("6 х 125 г кисело мляко", None, 0.75, "kg", False),
        ("2 x 1,5 л минерална вода", None, 3.0, "l", False),
        ("12 бр яйца размер M", None, 12.0, "pc", False),
        ("Картофи на кг", None, 1.0, "kg", True),
        ("Пилешко филе ок. 1,2 кг", None, 1.0, "kg", True),
        ("Картофи до 20 кг на клиент", "кг", 1.0, "kg", True),
    ],
)
def test_bulgarian_pack_size_regression_matrix(name, hint, quantity, unit, loose):
    size = parse_pack_size(name, hint)
    assert size is not None, name
    assert (size.quantity, size.unit, size.loose) == (quantity, unit, loose)


@pytest.mark.parametrize("raw", ["-1.23", "−2,45 €", "1.99 лв", "2 за 3,99", "1.234,56", "€1.50€", "1.009"])
def test_price_rejects_ambiguous_or_non_eur_amounts(raw):
    assert parse_price(raw) is None


def test_approximate_litres_and_euro_prefix():
    size = parse_pack_size("около 1 л")
    assert size and size.loose and size.unit == "l"
    assert parse_price("EUR 2,19") == Decimal("2.19")
