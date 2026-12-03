from dataclasses import replace
from datetime import date
from decimal import Decimal

import pytest

from koshiyam_scrapers.db import StoreRow
from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.models import RawOffer
from koshiyam_scrapers.pipeline import build_batch
from koshiyam_scrapers.sources.kzp import kaufland_store_offers

SOFIA = StoreRow("kaufland", "BG1000", "Kaufland София-Младост", "ул. Филип Аврамов 3", "София", None)
PLOVDIV = StoreRow("kaufland", "BG1200", "Kaufland Пловдив-Тракия", "бул. Освобождение 47", "Пловдив", None)


def offer(label: str, ekatte: str) -> RawOffer:
    return RawOffer("kaufland", "kzp_open_data", "100", "Домати на кг", Decimal("3.29"), None,
                    date(2026, 12, 1), date(2026, 12, 3), store_external_id=label, ekatte=ekatte)


def test_kzp_produces_canonical_store_metadata_and_prices_with_the_same_id():
    label = "Кауфланд Пловдив-Тракия,Освобо - rp.Пловдив,бул. Освобождение 47"
    original = offer(label, "56784")
    rows = list(kaufland_store_offers([original], [PLOVDIV, SOFIA]))
    assert rows == [replace(original, store_external_id="BG1200", store_name=PLOVDIV.name, store_address=PLOVDIV.address)]
    batch = build_batch(rows, IngredientMatcher())
    assert set(batch.stores) == {("kaufland", "BG1200")}
    assert batch.stores[("kaufland", "BG1200")].city == PLOVDIV.city
    assert [price.store_external_id for price in batch.prices] == ["BG1200"]


def test_kzp_skips_unconfirmed_addresses_once_per_branch(caplog):
    correct = offer("Кауфланд София-Младост - rp.София,ул. Филип Аврамов 3", "68134")
    other = offer("Кауфланд София-Младост - rp.София,ул. Филип Аврамов 3Б", "68134")
    # Neither a misleading official name nor a matching street in another city is enough.
    wrong_city = offer("Кауфланд Варна - гр. Варна,ул. Филип Аврамов 3", "10135")
    wrong_code = replace(correct, ekatte="10135")
    rows = list(kaufland_store_offers([correct, other, other, wrong_code, wrong_city], [SOFIA]))
    assert [row.store_external_id for row in rows] == ["BG1000"]
    assert len(caplog.records) == 3


def test_duplicate_official_address_fails_closed():
    sample = offer("Кауфланд София-Младост - rp.София,ул. Филип Аврамов 3", "68134")
    with pytest.raises(ValueError, match="no KZP Kaufland offers matched"):
        list(kaufland_store_offers([sample], [SOFIA, replace(SOFIA, external_id="BG1001")]))
