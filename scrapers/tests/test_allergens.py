"""Allergens declared in product names: the scraper list matches the backend's and the matcher fails closed."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from koshiyam_scrapers.allergens import ALLERGEN_KEYWORDS, declared_allergens
from koshiyam_scrapers.matcher import IngredientMatcher

SAFETY_TS = Path(__file__).resolve().parents[2] / "backend" / "src" / "domain" / "safety.ts"


def _backend_keywords() -> dict[str, tuple[str, ...]]:
    source = SAFETY_TS.read_text(encoding="utf-8")
    body = re.search(r"export const ALLERGEN_KEYWORDS: Record<string, string\[\]> = \{(.*?)\n\};", source, re.DOTALL)
    assert body, "ALLERGEN_KEYWORDS not found in backend/src/domain/safety.ts"
    return {
        m.group(1): tuple(re.findall(r'"([^"]*)"', m.group(2)))
        for m in re.finditer(r"(\w+): \[(.*?)\]", body.group(1), re.DOTALL)
    }


def test_keyword_list_matches_the_backend() -> None:
    assert ALLERGEN_KEYWORDS == _backend_keywords()


@pytest.mark.parametrize(
    ("name", "allergen"),
    [
        ("Панирано пилешко филе 500г", "gluten"),
        ("Корнфлейкс с мед 375г", "gluten"),
        ("Сусамов тахан с мед 300г", "sesame"),
        ("Мед с лешници 250г", "nuts"),
        ("Мляко с ориз 150г", "milk"),
        ("Пилешко филе с кашу", "nuts"),
    ],
)
def test_names_declare_their_allergens(name: str, allergen: str) -> None:
    assert allergen in declared_allergens(name)


def test_oat_flakes_are_not_nuts() -> None:
    assert declared_allergens("Овесени ядки 500г") == {"gluten"}


@pytest.mark.parametrize(
    "name",
    [
        "Панирано пилешко филе 500г",
        "Корнфлейкс с мед 375г",
        "Сусамов тахан с мед 300г",
        "Мед с лешници 250г",
        "Хрупкави мюсли с мед и бадеми",
        "Мляко с ориз 150г",
        "Пилешко филе с кашу 400г",
    ],
)
def test_matcher_leaves_products_with_extra_allergens_unmapped(name: str) -> None:
    assert IngredientMatcher().match(name) is None


@pytest.mark.parametrize(
    ("name", "ingredient"),
    [
        ("Пилешко филе 500г", "chicken_breast"),
        ("Пчелен мед 400г", "honey"),
        ("Ориз 1 кг", "rice"),
        ("Прясно мляко 3% 1л", "milk"),
    ],
)
def test_matcher_still_maps_plain_products(name: str, ingredient: str) -> None:
    match = IngredientMatcher().match(name)
    assert match is not None and match.ingredient.id == ingredient
