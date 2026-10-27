import io
import zipfile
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


def test_chain_for_file():
    assert kzp.chain_for_file("Лидл България_131071587.csv") == "lidl"
    assert kzp.chain_for_file("Метро България_1.csv") == "metro"
    assert kzp.chain_for_file("БИАНЧИ (Бианчи Трейдинг ЕООД)_205946095.csv") is None
