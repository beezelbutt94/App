"""No-provider regression tests for the cost firewall, model cascade and fail-closed review."""
from __future__ import annotations

import pytest

from koshiyam_scrapers.cascade_cache import process_cards, validate_shape
from koshiyam_scrapers.promotion_hash import FlyerItem, text_digest

URL = "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html"


def card(i: int) -> FlyerItem:
    return FlyerItem("kaufland", URL, f"Продукт {i} 1 kg, {i + 100} цента")


def digest(c: FlyerItem) -> str:
    return text_digest(retailer=c.retailer, source_url=c.url, language=c.language, raw=c.text)


def parsed(d: str, **changes) -> dict:
    return {
        "digest": d, "brand": "Марка", "product_name": "Продукт от брошура",
        "unit": "kg", "quantity": 1, "discounted_price_eur": 1.99,
        "original_price_eur": 2.39, "currency": "EUR",
        "valid_from": "2026-11-05", "valid_to": "2026-11-08",
        "aisle_category": "produce",
        **changes,
    }


def test_500_cards_only_100_enter_5_cheap_batches_and_bad_rows_are_individual():
    cards = [card(i) for i in range(500)]
    prior = {digest(c): parsed(digest(c)) for c in cards[:400]}
    invocations: list[list[str]] = []
    escalated: list[str] = []
    reviews: list[tuple[str, str]] = []
    writes: dict[str, tuple[FlyerItem, dict]] = {}
    bad_math = digest(cards[450])
    impossible_date = digest(cards[480])

    def cheap(batch):
        invocations.append([key for key, _ in batch])
        return [
            parsed(key, **(
                {"discounted_price_eur": 9.5, "original_price_eur": 3}
                if key == bad_math else
                {"valid_to": "2026-02-30"} if key == impossible_date else {}
            )) for key, _ in batch
        ]

    def premium(batch):
        key = batch[0][0]
        escalated.append(key)
        if key == impossible_date:
            raise ValueError("source date unreadable")
        return [parsed(key, discounted_price_eur=2.00, original_price_eur=2.39)]

    out = process_cards(cards, lookup=lambda keys: {k: prior[k] for k in keys if k in prior},
                        save=writes.update, cheap=cheap, premium=premium,
                        review=lambda key, item, reason: reviews.append((key, reason)))
    assert out.source_cards == 500
    assert out.unique_cards == 500
    assert out.cache_hits == 400
    assert out.hit_rate == 0.8
    assert out.cheap_batches == 5
    assert [len(x) for x in invocations] == [20] * 5
    assert out.premium_attempts == 2
    assert set(escalated) == {bad_math, impossible_date}
    assert out.parsed_new == 99
    assert len(writes) == 99
    assert out.manual_review == 1
    assert reviews[0][0] == impossible_date
    assert impossible_date not in out.observations
    assert out.observations[bad_math]["discounted_price_eur"] == "2.00"


def test_duplicates_and_cache_hits_skip_both_models():
    a = card(1)
    known = parsed(digest(a))
    result = process_cards([a, a], lookup=lambda keys: {keys[0]: known},
                           save=lambda *_: pytest.fail("cache hit was reinserted"),
                           cheap=lambda *_: pytest.fail("cheap model was called"),
                           premium=lambda *_: pytest.fail("premium model was called"),
                           review=lambda *_: pytest.fail("review was called"))
    assert (result.source_cards, result.unique_cards, result.cache_hits) == (2, 1, 1)



def test_repeated_digests_in_model_output_cannot_override_duplicate_violation():
    item = card(23)
    key = digest(item)
    escalated = []
    stored = {}
    result = process_cards(
        [item], lookup=lambda _: {}, save=stored.update,
        cheap=lambda _: [
            parsed(key, discounted_price_eur=3.99),
            parsed(key, discounted_price_eur=2.99),
            parsed(key, discounted_price_eur=1.99),
        ],
        premium=lambda batch: escalated.append(batch[0][0]) or [parsed(key)],
        review=lambda *_: pytest.fail("premium parser returned a valid result"),
    )
    assert result.premium_attempts == 1
    assert escalated == [key]
    assert stored[key][1]["discounted_price_eur"] == "1.99"


def test_premium_budget_caps_paid_attempts_then_routes_remaining_to_review():
    items = [card(i + 501) for i in range(40)]
    escalated = []
    reviewed = []
    result = process_cards(
        items, lookup=lambda _: {}, save=lambda _: None,
        cheap=lambda _: [],  # Missing items require a fallback.
        premium=lambda batch: escalated.append(batch[0][0]) or [parsed(batch[0][0])],
        review=lambda key, _item, reason: reviewed.append((key, reason)),
    )
    assert result.premium_attempts == 25
    assert result.manual_review == 15
    assert len(escalated) == 25
    assert len(reviewed) == 15
    assert all(reason == "premium_attempt_budget_exhausted" for _, reason in reviewed)


def test_one_failed_batch_only_escalates_its_members_not_previously_cached_rows():
    cards = [card(i) for i in range(3)]
    escalations = []
    result = process_cards(
        cards, lookup=lambda _: {}, save=lambda _: None,
        cheap=lambda _: (_ for _ in ()).throw(RuntimeError("provider error")),
        premium=lambda batch: escalations.append(batch[0][0]) or [parsed(batch[0][0])],
        review=lambda *_: pytest.fail("all fallback calls should pass"),
    )
    assert len(escalations) == 3
    assert result.manual_review == 0
    assert result.parsed_new == 3


@pytest.mark.parametrize("changes", [
    {"discounted_price_eur": 2.50, "original_price_eur": 2},
    {"discounted_price_eur": float("nan")},
    {"quantity": 0},
    {"unit": "pc"},
    {"currency": "BGN"},
    {"valid_from": "2026-12-01", "valid_to": "2026-11-01"},
    {"valid_to": "2026-02-30"},
    {"aisle_category": "guessed_actual_store_aisle"},
    {"original_price_eur": "2.999"},
])
def test_rejects_ambiguous_or_impossible_model_outputs(changes):
    with pytest.raises(ValueError):
        validate_shape(parsed(digest(card(1)), **changes))


def test_premium_call_budget_stops_after_25_and_quarantines_every_other_failed_card():
    calls = []
    reviews = []
    cards = [card(i) for i in range(30)]
    result = process_cards(
        cards, lookup=lambda _: {}, save=lambda _: None,
        cheap=lambda _: [],  # Nothing was valid.
        premium=lambda batch: calls.append(batch[0][0]) or [parsed(batch[0][0])],
        review=lambda key, item, reason: reviews.append((key, reason)),
    )
    assert len(calls) == 25
    assert result.premium_attempts == 25
    assert result.parsed_new == 25
    assert result.manual_review == 5
    assert all(reason == "premium_attempt_budget_exhausted" for _, reason in reviews)


def test_input_bound_and_digest_stability():
    with pytest.raises(ValueError, match="too many"):
        process_cards([card(i) for i in range(501)], lookup=lambda _: {}, save=lambda _: None,
                      cheap=lambda _: [], premium=lambda _: [], review=lambda *_: None)
    assert digest(FlyerItem("kaufland", URL, "  Продукт 1   1 kg  ")) == digest(
        FlyerItem("kaufland", URL, "Продукт 1 1 kg"))
