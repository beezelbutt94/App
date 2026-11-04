"""Deterministic boundaries for AI-extracted grocery offers.

This module deliberately does not infer allergens from names or marketing text.
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation

MIN_PRICE = Decimal("0.05")
MAX_PRICE = Decimal("500.00")


def verified_money(value: object) -> Decimal | None:
    """Accept only finite positive decimal prices; round half-up to euro cents."""
    if value is None or isinstance(value, bool):
        return None
    try:
        amount = Decimal(str(value).replace(",", "."))
        if not amount.is_finite() or not MIN_PRICE <= amount <= MAX_PRICE:
            return None
        # Reject sub-cent amounts instead of silently changing a claimed price.
        if amount != amount.quantize(Decimal("0.01")):
            return None
        return amount
    except (InvalidOperation, ValueError, TypeError):
        return None


def valid_promotion_window(start: date, end: date, observed: date) -> bool:
    """Reject expired, inverted and implausibly long AI-inferred promotions."""
    return start <= end and end >= observed and (end - start).days <= 31


def allergy_decision(
    declared: set[str] | None,
    precautionary: set[str] | None,
    restrictions: set[str],
    *,
    evidence_verified: bool,
) -> str:
    """Never mark a product safe when authoritative allergen evidence is missing."""
    if not evidence_verified or declared is None or precautionary is None:
        return "unverified"
    if restrictions & declared:
        return "contains"
    if restrictions & precautionary:
        return "cross_contact"
    return "no_match_found"
