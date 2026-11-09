"""Deterministic, security-aware pre-agent deduplication contract."""
import pytest

from koshiyam_scrapers.promotion_hash import (
    MAX_BATCH_ITEMS,
    FlyerItem,
    bounded_batches,
    canonical_text,
    text_digest,
    unique_new_strings,
)

URL = "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html"


def f(text: str) -> FlyerItem:
    return FlyerItem("kaufland", URL, text)


def test_whitespace_normalized_without_dropping_price_or_date():
    assert canonical_text("  Milka  100g\n  1.39 €  ") == "Milka 100g 1.39 €"
    assert text_digest(retailer="kaufland", source_url=URL, language="bg", raw="Milka  100g 1.39 €") == text_digest(
        retailer="kaufland", source_url=URL, language="bg", raw="Milka 100g 1.39 €",
    )
    assert text_digest(retailer="kaufland", source_url=URL, language="bg", raw="Milka 100g 1.39 €") != text_digest(
        retailer="kaufland", source_url=URL, language="bg", raw="Milka 100g 1.49 €",
    )


def test_scopes_prevent_reuse_across_retailers_languages_and_versions():
    a = {"retailer": "kaufland", "source_url": URL, "language": "bg", "raw": "Milka 100g 1.39 €"}
    key = text_digest(**a)
    assert key != text_digest(**(a | {"retailer": "lidl"}))
    assert key != text_digest(**(a | {"language": "en"}))
    assert key != text_digest(**(a | {"parser_version": "promo-parse-v2"}))


def test_cache_hits_and_duplicate_inputs_do_not_reenter_paid_batch():
    unique, lookup = unique_new_strings([f("A 1.00"), f("A 1.00"), f("B 2.00")], set())
    assert len(unique) == 2
    assert len(lookup) == 2
    hit = text_digest(retailer="kaufland", source_url=URL, language="bg", raw="A 1.00")
    unique, _ = unique_new_strings([f("A 1.00"), f("B 2.00")], {hit})
    assert [x.text for x in unique] == ["B 2.00"]


def test_invalid_or_oversized_input_fails_closed():
    with pytest.raises(ValueError):
        canonical_text("")
    with pytest.raises(ValueError):
        canonical_text("a" * 32769)
    with pytest.raises(ValueError):
        text_digest(retailer="not allowed!", source_url=URL, language="bg", raw="A")
    with pytest.raises(ValueError):
        text_digest(retailer="kaufland", source_url="http://example.com", language="bg", raw="A")


def test_batches_are_bounded():
    batches = bounded_batches([f(str(i)) for i in range(MAX_BATCH_ITEMS * 2 + 1)])
    assert list(map(len,batches)) == [MAX_BATCH_ITEMS,MAX_BATCH_ITEMS,1]
