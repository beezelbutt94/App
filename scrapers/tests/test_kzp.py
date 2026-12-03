import io
import zipfile
from dataclasses import replace
from datetime import date
from decimal import Decimal

from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.pipeline import build_batch
from koshiyam_scrapers.sources import kzp

HEADER = '"Населено място","Търговски обект","Наименование на продукта","Код на продукта","Категория","Цена на дребно","Цена в промоция"\n'
LIDL = HEADER + (
    '"10135","144 - Варна/бул. Вл.Варненчик 257","Свинска кайма 500г","1001","20","3.49","2.79"\n'
    '"10135","144 - Варна/бул. Вл.Варненчик 257","Лук на кг","1002","53","0.99",""\n'
    '"10135","115 - Варна/бул. Република 62","Свинска кайма 500г","1001","20","3.49",""\n'
    '"10135","115 - Варна/бул. Република 62","Паста за зъби","1003","81","1.02",""\n'
)
METRO = HEADER + (
    '"10135","14 Метро Варна - 9023, гр.Варна, кв. Владиславово","1КГ КАЙМА СМЕС 60/40","555","20","6.20","0"\n'
)


def _archive() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("Лидл България_131071587.csv", "﻿" + LIDL)
        zf.writestr("Метро България_121019891.csv", METRO)
        zf.writestr("ФАНТАСТИКО (ФАНТАСТИКО ГРУП ООД)_206255903.csv", HEADER)
    return buf.getvalue()


def test_parse_archive_filters_chains_and_parses_rows():
    offers = list(kzp.parse_archive(_archive(), date(2026, 10, 26), {"lidl", "metro"}))
    assert {o.chain for o in offers} == {"lidl", "metro"}
    first = offers[0]
    assert first.store_external_id == "144"
    assert first.store_address == "бул. Вл.Варненчик 257"
    assert first.price_eur == Decimal("3.49") and first.promo_price_eur == Decimal("2.79")
    assert first.valid_to == date(2026, 10, 28)
    metro = next(o for o in offers if o.chain == "metro")
    assert metro.store_external_id == "14" and metro.promo_price_eur is None  # "0" means no promo


def test_build_batch_maps_only_known_ingredients_with_sizes():
    offers = list(kzp.parse_archive(_archive(), date(2026, 10, 26), {"lidl", "metro"}))
    batch = build_batch(offers, IngredientMatcher())
    assert len(batch.stores) == 3
    assert batch.stores[("lidl", "144")].city == "Варна"
    assert batch.products[("lidl", "1001")].ingredient_id == "pork_mince"
    assert batch.products[("lidl", "1001")].pack_size == 0.5
    assert batch.products[("lidl", "1003")].ingredient_id is None  # toothpaste is not food
    # 2 x mince (two stores) + onions + METRO mince
    assert len(batch.prices) == 4


def test_kaufland_numeric_kzp_code_with_conflicting_names_is_skipped_whole():
    raw = next(kzp.parse_archive(_archive(), date(2026, 12, 1), {"lidl"}))
    pork = replace(raw, chain="kaufland", product_code="123", name="Кайма 500г")
    conflict = replace(pork, store_external_id="BG2000", name="Кайма 1кг")
    safe = replace(pork, product_code="124", name="Яйца 10 бр.")
    same = replace(safe, store_external_id="BG2000", name="ЯЙЦА   10 бр.")
    batch = build_batch([pork, conflict, safe, same], IngredientMatcher(),
                        known={"123": ("pork_mince", 0.5, "kg", "manual")})
    assert set(batch.products) == {("kaufland", "124")}
    assert [p.observed_name for p in batch.prices] == [safe.name, same.name]


def test_chain_for_file():
    assert kzp.chain_for_file("Лидл България_131071587.csv") == "lidl"
    assert kzp.chain_for_file("Метро България_1.csv") == "metro"
    assert kzp.chain_for_file("БИАНЧИ (Бианчи Трейдинг ЕООД)_205946095.csv") is None
    assert kzp.chain_for_file("ФАНТАСТИКО (ДАР Г.Н.)_831556063.csv") == "fantastico"
    assert kzp.chain_for_file("ФАНТАСТИКО (ФАНТАСТИКО ГРУП ООД)_206255903.csv") == "fantastico"
    assert kzp.chain_for_file("T Market (Максима България ЕООД)_131324923.csv") == "tmarket"
    assert kzp.chain_for_file("Бурлекс (ЦБА ЕАД)_202420609.csv") == "cba"
    assert kzp.chain_for_file("МИНИМАРТ (БГК АД)_207064349.csv") == "minimart"
    assert kzp.chain_for_file("ПАЦОНИ (Пацони Маркет ООД)_117650936.csv") == "patsoni"
    assert kzp.chain_for_file("КОМЕ СВА (КОМЕ ООД)_030466961.csv") == "kome"
    # Drugstores and pharmacies are not grocery chains
    assert kzp.chain_for_file("ДМ България (ДМ България ЕООД)_200150888.csv") is None
    assert kzp.chain_for_file("Lilly Drogerie (Лили Дрогерие ЕООД)_201035329.csv") is None


def test_split_store_formats_of_the_other_chains():
    assert kzp.split_store("Ф13 - УЛ. ШИПЧЕНСКИ ПРОХОД №46") == (
        "Ф13 - УЛ. ШИПЧЕНСКИ ПРОХОД №46", "Ф13 - УЛ. ШИПЧЕНСКИ ПРОХОД №46", "УЛ. ШИПЧЕНСКИ ПРОХОД №46")
    assert kzp.split_store("БУРЛЕКС БАЛЧИК - Ж.К. В.ЛЕВСКИ УЛ. ХР.БОТЕВ 24")[2] == "Ж.К. В.ЛЕВСКИ УЛ. ХР.БОТЕВ 24"
    assert kzp.split_store("Минимарт, 1001 гр. София ул. Ярослав Вешин 41")[2] == "гр. София ул. Ярослав Вешин 41"
    assert kzp.split_store("гр. Варна, ж.к. Чайка, бл. 20")[2] == "ж.к. Чайка, бл. 20"
    assert kzp.split_store("СЛАТИНА") == ("СЛАТИНА", "СЛАТИНА", None)
    # Lidl's numbered format is unchanged
    assert kzp.split_store("107 - София/бул. Райко Даскалов 2") == ("107", "София/бул. Райко Даскалов 2", "бул. Райко Даскалов 2")


def test_city_from_capitalised_store_names():
    from koshiyam_scrapers.geo import city_for

    assert city_for("40422", "КУБРАТ - ул. Цар Освободител 20") == "Кубрат"
    assert city_for("15829", "ГОЛЯМО ВРАНОВО - ул. Христо Ботев 13") == "Голямо Враново"
    assert city_for("20482", "БУРЛЕКС ДЕВНЯ - БУЛ. СЪЕДИНЕНИЕ 109") == "Девня"
    assert city_for("02659", "БАНКЯ") == "Банкя"
    assert city_for("68134", "СЛАТИНА") == "София"  # a known EKATTE code wins over the name
    assert city_for(None, "Ф13 - УЛ. ШИПЧЕНСКИ ПРОХОД №46") is None


def test_clean_address_for_geocoding():
    from koshiyam_scrapers.geo import clean_address

    assert clean_address("1047 град София, район Изгрев, ул. Атанас Далчев №2") == "ул. Атанас Далчев 2"
    assert clean_address("гр. София ул. Ярослав Вешин 41") == "ул. Ярослав Вешин 41"
    assert clean_address("ж.к. Стрелбище, ул. Червена роза 50") == "ж.к. Стрелбище, ул. Червена роза 50"
    assert clean_address("УЛ. ШИПЧЕНСКИ ПРОХОД №46") == "УЛ. ШИПЧЕНСКИ ПРОХОД 46"
    assert clean_address(None) is None


def test_chain_fallback_only_for_a_single_store_in_the_city(monkeypatch):
    from koshiyam_scrapers.geo import Geocoder

    g = Geocoder(max_requests=10)
    asked: list[str] = []

    class Resp:
        def raise_for_status(self):
            pass

        def json(self):
            return []

    monkeypatch.setattr(g._client, "get", lambda url, params: asked.append(params["q"]) or Resp())
    monkeypatch.setattr("koshiyam_scrapers.geo.time.sleep", lambda s: None)
    assert g.locate("Lidl", "ул. Цар Борис 7", "София", chain_stores_in_city=27) is None
    assert asked == ["ул. Цар Борис 7, София, България"]
    asked.clear()
    g.locate("Lidl", None, "Перник", chain_stores_in_city=1)
    assert asked == ["Lidl, Перник, България"]
    g.close()


def test_two_word_towns_keep_their_second_word():
    # Production, 3 Nov: "Бобов", "Долни" and "Момин" were stored for these stores.
    from koshiyam_scrapers.geo import city_for

    assert city_for(None, "гр. Бобов дол, ул. Димитър Благоев №28") == "Бобов дол"
    assert city_for(None, "гр. Долни чифлик, ул. Тича №25") == "Долни чифлик"
    assert city_for(None, "Минимарт, 2503 гр. Момин проход, ул. Христо Ботев №33") == "Момин проход"
    assert city_for(None, "гр. Стара Загора, ул. Цар Симеон Велики 6") == "Стара Загора"
    assert city_for(None, "гр. Варна ул. Тича 1") == "Варна"
    assert city_for(None, "гр. Варна, ул. Тича 1") == "Варна"


def test_billa_store_names_carry_the_town_in_capitals():
    from koshiyam_scrapers.geo import city_for

    assert city_for(None, "Билла 205 САНДАНСКИ УЛ. МАЛАШЕВСКА 13") == "Сандански"
    assert city_for(None, "Билла 405 НОВА ЗАГОРА УЛ. АНГЕЛ КЪНЧЕВ 68") == "Нова Загора"
    assert city_for(None, "Билла 339 ГРАФ ИГНАТИЕВО УЛ КАРЛОВСКО ШОСЕ 93") == "Граф Игнатиево"
    assert city_for(None, "Билла 706 СВИЩОВ ПЛОЩАД СВОБОДА 2") == "Свищов"
    assert city_for(None, "ГП I-6 KM 195 ДЯСНО 1 ОБЕКТ 6") is None
