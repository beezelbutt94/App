"""Operation Shield: a broken feed row (price missing, text, NaN, negative, absurd) is dropped, never fatal."""
from datetime import date
from decimal import Decimal

from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.models import RawOffer
from koshiyam_scrapers.pipeline import build_batch, sanitize_offer


def _offer(code: str, price, promo=None, loyalty=None) -> RawOffer:
    return RawOffer(chain="kaufland", source="scraper", product_code=code, name="Кисело мляко 400г",
                    price_eur=price, promo_price_eur=promo, valid_from=date(2026, 11, 3), valid_to=None,
                    loyalty_price_eur=loyalty)


def test_offers_with_a_missing_or_broken_price_are_dropped():
    offers = [_offer("ok", Decimal("1.29")), _offer("none", None), _offer("text", "n/a"), _offer("nan", Decimal("NaN")),
              _offer("zero", Decimal(0)), _offer("neg", Decimal(-1)), _offer("huge", Decimal(99999))]
    batch = build_batch(offers, IngredientMatcher(), {})
    assert batch.dropped_invalid_price == 6
    assert [p.product_code for p in batch.prices] == ["ok"]
    assert all(p.price_eur > 0 for p in batch.prices)


def test_a_promo_or_card_price_that_is_not_a_discount_is_cleared():
    o = sanitize_offer(_offer("x", Decimal("2.00"), promo=Decimal("2.50"), loyalty=None))
    assert o is not None and o.promo_price_eur is None
    o = sanitize_offer(_offer("x", "2.00", promo="1.50", loyalty="abc"))
    assert o is not None and (o.price_eur, o.promo_price_eur, o.loyalty_price_eur) == (Decimal("2.00"), Decimal("1.50"), None)


def test_legacy_ai_deals_can_never_write_to_trusted_price_history():
    from unittest.mock import patch

    from koshiyam_scrapers import run
    from koshiyam_scrapers.sources import deals

    with patch.object(run, "_ingest") as direct_writer:
        # Explicit AI-deals mode fails closed: use the independent staging endpoint.
        assert run.ingest_deals(None, ["deals"], set(), IngredientMatcher(), None) == 1
        # A legacy scraper failure has already been recorded by its source.
        # Never substitute unverified AI offers into the canonical catalog.
        fallback = min(deals.SITES)
        assert run.ingest_deals(None, [], {fallback}, IngredientMatcher(), None) == 0
        direct_writer.assert_not_called()
