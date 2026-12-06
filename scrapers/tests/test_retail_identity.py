from dataclasses import replace
from datetime import date
from decimal import Decimal

import pytest

from koshiyam_scrapers.matcher import IngredientMatcher, rejected_identity
from koshiyam_scrapers.models import RawOffer
from koshiyam_scrapers.pipeline import build_batch

CASES = [
    ("metro", "265090001001", "lemons", "БИО 750МЛ ПР.СЪД.FROSCH ЛИМОН"),
    ("kaufland", "01003460", "pasta", "Маслинoва паста натурална,тенекия 4 кг"),
    ("metro", "343640001001", "pasta", "800Г ДОМ.ПАСТА ДВ.КОНЦ. MC"),
    ("kome", "266696", "pasta", "паста доматена Cirio 700гр"),
    ("billa", "38950959", "pasta", "PLASMON ПЮРЕ ПАСТА С РИБА ТОН И ЗЕЛ 200Г"),
    ("fantastico", "123531", "pasta", "ПЮРЕ PLASMON ПАСТА, РИБА ТОН И ЗЕЛЕНЧУЦИ 200 ГР 7+ МЕС"),
    ("kaufland", "00087686", "white_cheese", "#Селска вита баничка със сирене 120г"),
    ("kaufland", "00088295", "dry_beans", "Luengo Сварен боб 570 g"),
    ("kaufland", "0dea977b27d61f91", "sunflower_oil", "Skin1004 Почистващо олио за лице"),
    ("kaufland", "20614511", "carrots", "K-Bio пюре морков 190г 5м+"),
    ("kaufland", "20614533", "rice", "K-Bio пюре зеленчуци,ориз,пиле 190г 5м+"),
    ("kaufland", "20727140", "pasta", "Plasmon Пюре зел,паста,риба тон200гр,7м+"),
    ("kaufland", "flyer:20605300", "chicken_breast", "Шеф Месар Панирано пилешко филе"),
    ("kome", "260434", "carrots", "BIO пюре HIPP морков, картоф, дива сьомга 190гр"),
    ("kome", "264320", "pasta", "пюре Plasmon бебешка паста с риба тон и зеленчуци 7+м 200гр"),
    ("lidl", "7210322", "lemons", "Универс.почистващи кърпи с лимон"),
]


@pytest.mark.parametrize(("chain", "sku", "ingredient", "name"), CASES)
def test_bad_mappings_blocked_with_changed_sku_or_name_and_cached_overrides(chain, sku, ingredient, name):
    matcher = IngredientMatcher()
    assert rejected_identity(ingredient, name)
    assert rejected_identity(ingredient, "shortened label", chain, sku)
    assert matcher.match(name) is None
    row = RawOffer(chain, "kzp_open_data", sku, name, Decimal("1.10"), None, date(2026, 12, 4), None)
    for source in ("manual", "ai", "rules"):
        batch = build_batch([row], matcher, {sku: (ingredient, 0.2, "kg", source)})
        assert batch.products[(chain, sku)].ingredient_id is None
        assert batch.prices == []


def test_conflicting_observations_do_not_reinstate_a_prepared_product():
    row = RawOffer("billa", "kzp_open_data", "new", "Моркови 1 кг", Decimal("1.10"), None, date(2026, 12, 4), None)
    mixed = replace(row, name="Пюре моркови и сьомга")
    matcher = IngredientMatcher()
    assert len(build_batch([row], matcher).prices) == 1
    for rows in ([row, mixed], [mixed, row]):
        assert not build_batch(rows, matcher, {"new": ("carrots", 1, "kg", "manual")}).prices
    assert matcher.match("500МЛ ДОМАТ.ПЮРЕ 7% PHILICON").ingredient.id == "tomato_passata"
    assert rejected_identity("tomatoes", "500МЛ ДОМАТ.ПЮРЕ 7% PHILICON")
    assert matcher.match("Доматено пюре 500г").ingredient.id == "tomato_passata"


@pytest.mark.parametrize(("ingredient", "label"), [
    ("pasta", "Astera паста Microgranules 75 мл"),
    ("pasta", "ASTERA ПАСТА VITAMIN 3 110ГР"),
    ("pasta", "Суха паста Ретро"),
    ("lemons", "КЪРПИЧКИ ВЛАЖНИ HANKIES ЛИМОН 72 БР"),
    ("pasta", "SENSODYNE ADVANCE CLEAN 75МЛ ПАСТА ЗА ЗЪ"),
    ("peppers", "Мортадела с чушка 600 г."),
    ("peppers", "Мегдана Лионски колбас с чушка 900г"),
    ("leeks", "КЕН Сланина с праз ~180г, вакуум кг"),
    ("bulgur", "HippOrganic булгур,зеленч,пуешко12м+250г"),
    ("honey", "25ГР. ЧАЙ GT ЛАЙКА, МЕД И ВАНИЛИЯ"),
    ("tomatoes", "K-Bio Кълцани домати с лук и чесън 400г"),
    ("pickles", "Корнишони на кг"),
    ("frozen_peas", "Зелен грах 680гр.Каликонс"),
    ("dry_beans", "KLC Бял боб 850мл/530 г"),
    ("white_cheese", "БЕЛЛА 120ГР СЕЛСКА ВИТА Б-ЦА СИРЕНЕ 40БР"),
])
def test_block_ambiguous_product_forms_from_city_baskets(ingredient, label):
    assert rejected_identity(ingredient, label)
