import json
from dataclasses import replace
from datetime import date
from types import SimpleNamespace

import pytest

from koshiyam_scrapers.db import StoreRow
from koshiyam_scrapers.sources import kaufland
from tests.test_retailers import _kaufland_page

STORE = StoreRow("kaufland", "BG3400", "Kaufland Варна", "ул. Девня", "Варна", None)
AS_OF = date(2026, 10, 27)
STORES = [replace(STORE, external_id=code, name=f"Store {code}") for code in kaufland.FLYER_STORES]


def _article(store, n):
    sku = f"{n:08d}"
    return {"klNr": sku, "offerId": f"20261027000000.{sku}.BG.{store[2:]}.0001",
            "dateFrom": "2026-10-27", "dateTo": "2026-11-02", "title": f"Лимони {sku}",
            "formattedPrice": "0,89 €", "formattedOldPrice": "1,99 €",
            "unit": "кг", "listImage": "https://example.test/00078390_P"}


def _page_store(*ids, articles=None):
    categories = [{"offerCategoryId": f"{store}_20261027000000_02",
                   "offers": articles if articles is not None else [_article(store, n) for n in range(60)]}
                  for store in ids]
    data = {"component": "OfferTemplate", "props": {"offerData": {"cycles": [{"categories": categories}]}}}
    return "<script>window.SSR['page'] = " + json.dumps(data, separators=(",", ":")) + ";</script>"


def test_fetch_publishes_prices_only_for_the_identified_store():
    def get(url, headers):
        store = url.split("storeName=")[1]
        assert headers == {"Cookie": f"x-aem-variant={store}"}
        return SimpleNamespace(text=_page_store(store) + _kaufland_page(60))

    offers = list(kaufland.fetch(SimpleNamespace(get=get), AS_OF, stores=STORES))
    assert {o.store_external_id for o in offers} == {"BG1000", "BG3400", "BG4000", "BG2020"}
    assert len(offers) == 240
    assert {(o.store_external_id, o.store_name, o.store_address) for o in offers} == {
        (s.external_id, s.name, s.address) for s in STORES
    }


@pytest.mark.parametrize("ids", [(), ("BG9999",), ("BG3400", "BG1000")])
def test_unknown_or_mixed_stores_cannot_be_published_as_chainwide(ids):
    with pytest.raises(kaufland.LayoutChanged):
        kaufland.parse_offers(_page_store(*ids), AS_OF, store=STORE)


def test_sku_dates_pack_and_prices_come_from_article_and_conflicts_are_withheld():
    rows = [_article(STORE.external_id, n) for n in range(60)]
    rows[0].update(loyaltyFormattedPrice="0,59 €")
    rows[1]["detailDescription"] = "Вземи 2, плати 1"
    rows[2]["dateTo"] = "2026-10-26"
    rows[3]["formattedPrice"] = "0,29 лв."
    rows[4]["offerId"] = rows[0]["offerId"]
    rows.append(dict(rows[5], formattedPrice="0,01 €"))
    offers = kaufland.parse_offers(_page_store(STORE.external_id, articles=rows), AS_OF, store=STORE)
    assert len(offers) == 55
    first = offers[0]
    assert (first.product_code, first.valid_to, first.unit_hint) == ("flyer:00000000", date(2026, 11, 2), "кг")
    assert tuple(map(str, (first.price_eur, first.promo_price_eur, first.loyalty_price_eur))) == ("1.99", "0.89", "0.59")
    assert all(o.product_code.startswith("flyer:") and o.store_external_id == STORE.external_id for o in offers)


@pytest.mark.parametrize("wrong_store", ["BG3400", "BG2020"])
def test_fallback_to_default_store_cannot_publish_partial_batch(monkeypatch, wrong_store):
    def get(url, headers):
        store = url.split("storeName=")[1]
        return SimpleNamespace(text=_page_store("BG1000" if store == wrong_store else store) + _kaufland_page(60))

    def rendered(url, selector, *, cookies):
        assert cookies == {"x-aem-variant": wrong_store}
        return _page_store("BG1000") + _kaufland_page(60)

    monkeypatch.setattr(kaufland, "fetch_rendered", rendered)
    with pytest.raises(kaufland.LayoutChanged, match=wrong_store):
        next(kaufland.fetch(SimpleNamespace(get=get), AS_OF, stores=STORES))


def test_same_sku_with_different_regional_pack_sizes_is_withheld_everywhere():
    def get(url, headers):
        store = url.split("storeName=")[1]
        rows = [_article(store, n) for n in range(60)]
        if store == "BG3400":
            rows[0]["unit"] = "500 г"
        return SimpleNamespace(text=_page_store(store, articles=rows))

    offers = list(kaufland.fetch(SimpleNamespace(get=get), AS_OF, stores=STORES))
    assert len(offers) == 236
    assert all(o.product_code != "flyer:00000000" for o in offers)


@pytest.mark.parametrize("element,condition", [
    ("k-product-tile__promo", "ВЗЕМИ 1+1 БЕЗПЛАТНО"),
    ("k-product-tile__promo", "Вземи 3, плати 2"),
    ("k-product-section__headline", "Вземи 4 + 2 деликатеси"),
])
def test_bundle_total_never_becomes_a_single_pack_quote(element, condition):
    page = _kaufland_page(60)
    target = "k-product-section__subheadline" if "section" in element else "k-product-tile__main"
    page = page.replace(f'<div class="{target}">', f'<div class="{element}">{condition}</div><div class="{target}">')
    with pytest.raises(kaufland.LayoutChanged):
        kaufland.parse_offers(page, AS_OF)


def test_purchase_caps_withhold_repeat_quotes_only_at_the_affected_store():
    def get(url, headers):
        store = url.split("storeName=")[1]
        rows = [_article(store, n) for n in range(60)]
        rows[2]["detailDescription"] = "капацитет до 250 г кафе на зърна"
        if store == "BG3400":
            rows.append(dict(rows[0], detailDescription="кг  до 5 кг  на  покупка"))
            rows[1]["detailDescription"] = "Захар\n1 кг\nдо 30 бр. на покупка"
        return SimpleNamespace(text=_page_store(store, articles=rows))

    offers = list(kaufland.fetch(SimpleNamespace(get=get), AS_OF, stores=STORES))
    assert len(offers) == 238
    for offer in offers:
        if offer.store_external_id == "BG3400":
            assert offer.product_code not in {"flyer:00000000", "flyer:00000001"}
