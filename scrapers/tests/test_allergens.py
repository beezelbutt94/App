"""Allergens declared in product names: the scraper list matches the backend's and the matcher fails closed."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from koshiyam_scrapers.allergens import (
    ALLERGEN_KEYWORDS,
    LOOKALIKE_CYRILLIC,
    LOOKALIKE_LATIN,
    NOT_ALLERGENS,
    allergens_beyond,
    declared_allergens,
)
from koshiyam_scrapers.catalog_data import INGREDIENTS
from koshiyam_scrapers.matcher import IngredientMatcher

BACKEND = Path(__file__).resolve().parents[2] / "backend"
SAFETY_TS = BACKEND / "src" / "domain" / "safety.ts"
# Example names the backend's own tests read too (backend/test/safety.test.ts): both must find the same allergens.
SHARED_NAMES = json.loads((BACKEND / "test" / "allergenNames.json").read_text(encoding="utf-8"))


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


def test_benign_phrases_and_lookalike_letters_match_the_backend() -> None:
    source = SAFETY_TS.read_text(encoding="utf-8")
    phrases = re.search(r"export const NOT_ALLERGENS = \[(.*?)\];", source, re.DOTALL)
    assert phrases, "NOT_ALLERGENS not found in backend/src/domain/safety.ts"
    assert NOT_ALLERGENS == tuple(re.findall(r'"([^"]*)"', phrases.group(1)))
    for constant, value in (("LOOKALIKE_LATIN", LOOKALIKE_LATIN), ("LOOKALIKE_CYRILLIC", LOOKALIKE_CYRILLIC)):
        found = re.search(rf'export const {constant} = "([^"]*)";', source)
        assert found, f"{constant} not found in backend/src/domain/safety.ts"
        assert found.group(1) == value


@pytest.mark.parametrize(("name", "allergens"), [(case["name"], case["allergens"]) for case in SHARED_NAMES])
def test_names_declare_exactly_what_the_backend_reads(name: str, allergens: list[str]) -> None:
    assert declared_allergens(name) == set(allergens)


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
        # Retailer spelling: Latin look-alike letters inside a Cyrillic word, and other forms of the same word.
        "Пълнозърнест хляб с opexи 500г",
        "Бял хляб със cуcaм 400г",
        "Пилешко филе в cмeтaнoв сос 500г",
        "Пилешко филе в сметанов сос 500г",
        "Пилешко филе в горчичен сос 500г",
        "Ориз с фъстъчен сос 300г",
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
        # Names that only sound like an allergen: tomato paste is not pasta, bread yeast is not bread.
        ("Доматена паста 200г", "tomato_passata"),
        ("Суха мая за хляб 7г", "dry_yeast"),
        ("Kaшкавал Витоша 400г", "kashkaval"),
    ],
)
def test_matcher_still_maps_plain_products(name: str, ingredient: str) -> None:
    match = IngredientMatcher().match(name)
    assert match is not None and match.ingredient.id == ingredient


def test_no_catalogue_name_declares_an_allergen_its_own_ingredient_lacks() -> None:
    # Such an alias could never be matched: the allergen check would refuse every product carrying it.
    unreachable = [
        (ingredient.id, name, sorted(extra))
        for ingredient in INGREDIENTS
        for name in dict.fromkeys((*ingredient.aliases, ingredient.name_bg, ingredient.name_en))
        if (extra := allergens_beyond(name, ingredient))
    ]
    assert unreachable == []
