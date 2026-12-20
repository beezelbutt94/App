from datetime import date
from decimal import Decimal

import pytest

from koshiyam_scrapers.normalize import parse_pack_size
from koshiyam_scrapers.sources import billa, kaufland

TILE = """
<div class="k-grid__item"><a class="k-product-tile" href="#">
 <div class="k-product-tile__main"><div class="k-product-tile__image">
  <img class="k-image k-product-tile__main-image" src="https://media.kaufland.com/images/PPIM/KMO/BG300_0970{n:04d}_P.jpg"></div>
  <div class="k-product-tile__text"><div class="k-product-tile__title">Жълт лук кг {n}</div>
  <div class="k-product-tile__subtitle">Клас: I</div><div class="k-product-tile__unit-price">кг</div></div></div>
 <div class="k-product-tile__bottom"><div class="k-product-tile__pricetags"><div class="k-product-tile__pricetags-normal">
  <div class="k-price-tag"><div class="k-price-tag__discount">-61%</div><div class="k-price-tag__price">0,33 €</div>
  <div class="k-price-tag__old-price"><span class="k-price-tag__old-price-line-through">0,85 €</span></div></div>
 </div></div></div></a></div>
"""


def _kaufland_page(tiles: int) -> str:
    body = "".join(TILE.format(n=i) for i in range(tiles))
    return (
        '<div class="k-product-section"><div class="k-product-section__subheadline">'
        "Предложенията са валидни на 27.10.</div>"
        f'<div class="k-product-section__grid">{body}</div></div>'
    )


def test_kaufland_parses_tiles():
    offers = kaufland.parse_offers(_kaufland_page(60), date(2026, 10, 27))
    assert len(offers) == 60
    o = offers[0]
    assert o.chain == "kaufland" and o.store_external_id is None
    assert o.price_eur == Decimal("0.85") and o.promo_price_eur == Decimal("0.33")
    assert o.valid_from == o.valid_to == date(2026, 10, 27)
    assert o.unit_hint == "кг" and o.product_code == "09700000"


NORMAL_TAG = """<div class="k-product-tile__pricetags-normal">
  <div class="k-price-tag"><div class="k-price-tag__price">{price} €</div>
  <div class="k-price-tag__old-price"><span class="k-price-tag__old-price-line-through">{regular} €</span></div></div>
 </div>"""
CARD_TAG = """<div class="k-product-tile__pricetags-loyalty">
  <div class="k-price-tag k-price-tag--xtra" is-k-card-only="true"><div class="k-price-tag__with-card"></div>
  <div class="k-price-tag__price">{card} €</div>
  <div class="k-price-tag__old-price"><span class="k-price-tag__old-price-line-through">{regular} €</span></div></div>
 </div>"""


def _tile_with_tags(code: str, tags: str) -> str:
    return (f'<a class="k-product-tile"><img class="k-product-tile__main-image" src="https://media.kaufland.com/x/BG300_{code}_P.jpg">'
            f'<div class="k-product-tile__title">Сирене {code}</div>'
            f'<div class="k-product-tile__pricetags">{tags}</div></a>')


def test_kaufland_card_prices_are_kept_apart():
    extra = (_tile_with_tags("09709001", NORMAL_TAG.format(price="0,33", regular="0,85") + CARD_TAG.format(card="0,29", regular="0,85"))
             + _tile_with_tags("09709002", CARD_TAG.format(card="1,38", regular="2,07")))
    page = _kaufland_page(58).replace('<div class="k-product-section__grid">', '<div class="k-product-section__grid">' + extra, 1)
    offers = {o.product_code: o for o in kaufland.parse_offers(page, date(2026, 10, 27))}
    both, only = offers["09709001"], offers["09709002"]
    assert (both.price_eur, both.promo_price_eur, both.loyalty_price_eur) == (Decimal("0.85"), Decimal("0.33"), Decimal("0.29"))
    # Card-only offer: the planner pays the regular price; the card price is only shown as a badge.
    assert (only.price_eur, only.promo_price_eur, only.loyalty_price_eur) == (Decimal("2.07"), None, Decimal("1.38"))
    assert offers["09700000"].loyalty_price_eur is None


def test_kaufland_detects_layout_change():
    with pytest.raises(kaufland.LayoutChanged):
        kaufland.parse_offers("<html><body>Нещо се обърка</body></html>", date(2026, 10, 27))


@pytest.mark.parametrize(("hint", "expected"), [
    ("5 кг в мрежа", (5.0, "kg", False)),
    ("1 кг", (1.0, "kg", False)),
    ("300 г", (0.3, "kg", False)),
    ("10 бр. в опаковка", (10.0, "pc", False)),
    ("6 х 0,5 л кен", (3.0, "l", False)),
    ("18 бр. х 50 г", (0.9, "kg", False)),
    ("кг", (1.0, "kg", True)),
    ("за 1 кг", (1.0, "kg", True)),
    ("за 1 л", (1.0, "l", True)),
    ("за 1 бр.", (1.0, "pc", False)),
    ("75 мл или 1 бр.", None),
    ("0,5 - 1 кг", None),
    ("10 бр. на покупка", None),
    ("5+1 х 0,5 л кен", None),
])
def test_kaufland_shelf_pack_is_exact(hint, expected):
    tile = _kaufland_page(60).replace("кг</div>", f"{hint}</div>")
    offer = kaufland.parse_offers(tile, date(2026, 10, 27))[0]
    pack = parse_pack_size(offer.name, offer.unit_hint)
    assert ((pack.quantity, pack.unit, pack.loose) if pack else None) == expected


BILLA_ROW = """
<div class="product">
  <div class="actualProduct">Супер цена - Обичам Кашкавал от краве мляко БДС 800 г {n}</div>
  <div class="priceText">ПРЕДИШНА<br>ЦЕНА</div>
  <div><span class="price">10.99</span><span class="currency">€</span><span class="price">18%</span><span class="currency">лв.</span></div>
  <div class="priceText"></div><div class="discount"></div>
  <div><span class="price">8.99</span><span class="currency">€</span></div>
</div>
"""


def test_billa_parses_rows_and_validity():
    html = ('<div class="productSection"><div class="product"><div class="actualProduct">'
            "Валидност: от четвъртък 22,10, до сряда 28.10,2026 г.</div></div>"
            + "".join(BILLA_ROW.format(n=i) for i in range(40)) + "</div>")
    offers = billa.parse_brochure(html, date(2026, 10, 27))
    assert len(offers) == 40
    o = offers[0]
    assert o.name.startswith("Обичам Кашкавал")
    assert o.price_eur == Decimal("10.99") and o.promo_price_eur == Decimal("8.99")
    assert (o.valid_from, o.valid_to) == (date(2026, 10, 22), date(2026, 10, 28))


def test_billa_missing_or_reversed_period_is_not_guessed():
    for label in ("Брошура", "от сряда 28.10.2026 до четвъртък 22.10.2026"):
        with pytest.raises(billa.LayoutChanged):
            billa.parse_validity(label, date(2026, 10, 27))


def test_billa_card_price_is_not_a_public_discount(monkeypatch):
    monkeypatch.setattr(billa, "MIN_EXPECTED_ROWS", 1)
    row = BILLA_ROW.format(n=1).replace("Супер цена", "Само с BILLA Card")
    page = '<div class="productSection">от четвъртък 22.10.2026 до сряда 28.10.2026' + row + "</div>"
    offer, = billa.parse_brochure(page, date(2026, 10, 27))
    assert offer.effective_price == Decimal("10.99")
    assert offer.promo_price_eur is None
    assert offer.loyalty_price_eur == Decimal("8.99")


def test_billa_requires_permission(monkeypatch):
    monkeypatch.delenv("BILLA_SCRAPE_PERMITTED", raising=False)
    with pytest.raises(billa.SourceNotPermitted):
        list(billa.fetch(client=None))


def test_kaufland_store_finder():
    stores = kaufland.parse_stores([
        {"n": "BG1000", "lat": "42.6453868", "lng": "23.3784502", "cn": "Kaufland София-Младост",
         "sn": "ул. Филип Аврамов 3", "t": "София"},
        {"n": "", "cn": "broken"},
    ])
    assert len(stores) == 1
    s = stores[0]
    assert (s.chain, s.external_id, s.city, s.lat) == ("kaufland", "BG1000", "София", 42.6453868)


def test_billa_store_finder_payload():
    # Trimmed copy of the Nuxt payload on billa.bg/magazini: values are referenced by index.
    payload = [
        {"stores": 1}, ["ShallowReactive", 2], [3, 9],
        {"storeId": 4, "displayName": 5, "city": 6, "street": 7, "position": 8},
        "38-546", "VARNA PATSTROY", "Варна", "Ул. Ак. Андрей Сахаров 3", {"lat": 12, "lng": 13},
        {"storeId": 10, "city": 6, "street": 11, "position": 14},
        "38-999", "бул. Владислав Варненчик 1", 43.220657, 27.898653, {"lat": 15},
        "not a number",
    ]
    html = ('<html><script type="application/json" id="__NUXT_DATA__">'
            + __import__("json").dumps(payload, ensure_ascii=False) + "</script></html>")
    stores = billa.parse_stores(html)
    assert [s.external_id for s in stores] == ["38-546", "38-999"]
    first, second = stores
    assert (first.chain, first.city, first.lat, first.lng) == ("billa", "Варна", 43.220657, 27.898653)
    assert first.address == "Ул. Ак. Андрей Сахаров 3"
    assert (second.lat, second.lng) == (None, None)  # broken position is tolerated, not invented


def test_billa_store_finder_without_payload_is_a_layout_change():
    import pytest
    with pytest.raises(billa.LayoutChanged):
        billa.parse_stores("<html>maintenance</html>")


@pytest.mark.parametrize(("label", "as_of", "expected"), [
    ("Валидно от 30.11. до 06.12.", date(2026, 12, 1), (date(2026, 11, 30), date(2026, 12, 6))),
    ("28.12. – 03.01.", date(2027, 1, 1), (date(2026, 12, 28), date(2027, 1, 3))),
    ("28.12.2026 — 03.01.", date(2026, 12, 31), (date(2026, 12, 28), date(2027, 1, 3))),
    ("28.12. – 03.01.2027", date(2026, 12, 31), (date(2026, 12, 28), date(2027, 1, 3))),
    ("Валидно на 01.01.", date(2026, 12, 31), (date(2027, 1, 1), date(2027, 1, 1))),
    ("Валидно от 30.11.", date(2026, 12, 1), None),
    ("", date(2026, 12, 1), None),
    ("31.11. – 06.12.", date(2026, 12, 1), None),
    ("09.12. – 06.12.", date(2026, 12, 1), None),
])
def test_kaufland_validity_requires_a_real_window(label, as_of, expected):
    assert kaufland.parse_validity(label, as_of) == expected


def test_kaufland_isolates_expired_or_undated_sections():
    day = date(2026, 10, 28)
    expired = _kaufland_page(60)
    unknown = expired.replace("валидни на 27.10.", "валидни от 27.10.")
    current = expired.replace("валидни на 27.10.", "валидни на 28.10.")
    assert len(kaufland.parse_offers(expired + unknown + current, day)) == 60
    with pytest.raises(kaufland.LayoutChanged, match="validity"):
        kaufland.parse_offers(expired + unknown, day)
