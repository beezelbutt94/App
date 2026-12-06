from datetime import date
from decimal import Decimal

import pytest

from koshiyam_scrapers.sources.trista import validate_rows

URL = "https://trista.bg/t300/bro/2026-11-01-2b6fde7b/varna/broshura.pdf"


def offer(**overrides):
    row = {
        "city": "varna", "source_url": URL, "review_status": "approved", "name": "Кисело мляко Домашенъ 2%",
        "pack": "500 г", "price_eur": "0.59", "regular_price_eur": "0.79",
        "valid_from": "2026-11-01", "valid_to": "2026-11-15", "page": 3,
    }
    row.update(overrides)
    return row


def test_verified_offer_and_dedupe():
    out = validate_rows([offer(), offer()], today=date(2026, 11, 14))
    assert len(out) == 1
    assert out[0].city == "varna" and out[0].price_eur < out[0].regular_price_eur


@pytest.mark.parametrize("pack", [
    "500 г", "1.5 кг", "1,5 л", "200–300 гр", "1 KG", "6 бр",
    "0,5 кг", "1.5 KG", "400–500 гр", "1 л", "250 мл",
])
def test_measurable_packs_and_explicit_euro_prices(pack):
    [row] = validate_rows([offer(pack=pack)], today=date(2026, 11, 14))
    assert row.pack == pack
    assert row.price_eur == Decimal("0.59")
    assert row.regular_price_eur == Decimal("0.79")


@pytest.mark.parametrize("price", ["0.5", "0,59", "0x59", "NaN", "-0.59", "500.01", "0.00"])
def test_non_decimal_or_out_of_bounds_prices_rejected(price):
    with pytest.raises(ValueError):
        validate_rows([offer(price_eur=price)], today=date(2026, 11, 14))


def test_expired_or_future_brochure_cannot_become_current():
    assert validate_rows([offer()], today=date(2026, 11, 16)) == []
    assert validate_rows([offer()], today=date(2026, 10, 31)) == []


@pytest.mark.parametrize("change", [
    {"city": "sofia"}, {"price_eur": "0,59"}, {"pack": ""}, {"pack": "1 буркан"},
    {"price_eur": "0x59"}, {"price_eur": "0.5"}, {"pack": r"\d г"},
    {"price_eur": "2.00"}, {"regular_price_eur": "0.25"},
    {"valid_to": "2026-12-31"}, {"source_url": "https://evil.example/broshura.pdf"},
    {"page": 0}, {"review_status": "ocr_pending_visual_confirmation"},
])
def test_bad_or_unsubstantiated_offer_rejected(change):
    with pytest.raises(ValueError):
        validate_rows([offer(**change)], today=date(2026, 11, 14))
