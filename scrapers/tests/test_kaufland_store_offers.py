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


def _page_store(*ids):
    categories = [{"offerCategoryId": f"{store}_20261027000000_02", "offers": [{}]} for store in ids]
    data = {"component": "OfferTemplate", "props": {"offerData": {"cycles": [{"categories": categories}]}}}
    return "<script>window.SSR['page'] = " + json.dumps(data, separators=(",", ":")) + ";</script>"


def test_fetch_publishes_prices_only_for_the_identified_store():
    def get(url, headers):
        store = url.split("storeName=")[1]
        assert headers == {"Cookie": f"x-aem-variant={store}"}
        return SimpleNamespace(text=_page_store(store) + _kaufland_page(60))

    offers = list(kaufland.fetch(SimpleNamespace(get=get), AS_OF, stores=STORES))
    assert len(offers) == 180
    assert {(o.store_external_id, o.store_name, o.store_address) for o in offers} == {
        (s.external_id, s.name, s.address) for s in STORES
    }


@pytest.mark.parametrize("ids", [(), ("BG9999",), ("BG3400", "BG1000")])
def test_unknown_or_mixed_stores_cannot_be_published_as_chainwide(ids):
    with pytest.raises(kaufland.LayoutChanged):
        kaufland._check_published_store(_page_store(*ids), "BG3400")


def test_fallback_to_default_store_cannot_publish_partial_batch(monkeypatch):
    def get(url, headers):
        return SimpleNamespace(text=_page_store("BG1000") + _kaufland_page(60))

    def rendered(url, selector, *, cookies):
        assert cookies == {"x-aem-variant": "BG3400"}
        return _page_store("BG1000") + _kaufland_page(60)

    monkeypatch.setattr(kaufland, "fetch_rendered", rendered)
    with pytest.raises(kaufland.LayoutChanged, match="BG3400"):
        next(kaufland.fetch(SimpleNamespace(get=get), AS_OF, stores=STORES))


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
