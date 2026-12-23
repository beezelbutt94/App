"""Map raw product names to canonical ingredient ids using the alias dictionary."""

from __future__ import annotations

import re
from dataclasses import dataclass

from .allergens import LOOKALIKE_CYRILLIC, LOOKALIKE_LATIN, allergens_beyond
from .catalog_data import GLOBAL_EXCLUDE, INGREDIENTS, Ingredient

# Latin letters that look Cyrillic; retailer data often mixes them ("Kaшкавал", "OHT").
_HOMOGLYPHS = str.maketrans(LOOKALIKE_LATIN, LOOKALIKE_CYRILLIC)
_HAS_CYRILLIC = re.compile(r"[а-я]")


def _fix_homoglyphs(word: str) -> str:
    return word.translate(_HOMOGLYPHS) if _HAS_CYRILLIC.search(word) or word in ("oht",) else word


def _norm(text: str) -> str:
    # KZP sometimes concatenates a Latin brand with the capitalised Bulgarian product name.
    text = re.sub(r"(?<=[a-z])(?=[А-Я])", " ", text)
    text = text.lower().replace("ё", "е")
    text = " ".join(_fix_homoglyphs(w) for w in text.split())
    text = re.sub(r"[^\w\s%/]", " ", text)
    return f" {' '.join(text.split())} "


def _matches_exclusion(name: str, term: str) -> bool:
    # Juice is a whole word; other configured exclusions intentionally include stems.
    return (f" {term} " if term == "сок" else f" {term}") in name


@dataclass(frozen=True)
class Match:
    ingredient: Ingredient
    alias: str


class IngredientMatcher:
    """Longest-alias-wins substring matcher with per-ingredient and global exclusions.

    Aliases are matched on word starts so that "лук" matches "жълт лук кг" but not
    "клуб". Ambiguous or unknown names, and names that declare an allergen the matched
    ingredient does not carry, return None and are left for the AI structurer.
    """

    def __init__(self, ingredients: list[Ingredient] | None = None) -> None:
        self._entries: list[tuple[str, Ingredient]] = []
        self._retail: dict[tuple[str, str, str, str], Ingredient] = {}
        for ing in ingredients or INGREDIENTS:
            if ing.retail_identities is not None:
                for chain, source, code, label in ing.retail_identities:
                    self._retail[(chain, source, code, " ".join(label.casefold().split()))] = ing
                if not ing.allow_name_matching_with_identities:
                    continue
            for alias in dict.fromkeys([*ing.aliases, ing.name_bg.lower(), ing.name_en.lower()]):
                self._entries.append((_norm(alias).rstrip(), ing))
        # Longer aliases first: "кайма смес" must beat "кайма".
        self._entries.sort(key=lambda e: len(e[0]), reverse=True)
        self._global_exclude = [_norm(w).strip() for w in GLOBAL_EXCLUDE]

    def match(self, raw_name: str, *, chain: str = "", source: str = "", code: str = "") -> Match | None:
        """Pick the alias that appears earliest in the name (Bulgarian product names lead with the
        head noun: "Кашкавал от краве мляко" is cheese, not milk); ties go to the longest alias."""
        label = " ".join(raw_name.casefold().split())
        retail = self._retail.get((chain, source, code, label))
        if retail is not None:
            return Match(retail, label)
        name = _norm(raw_name)
        if any(_matches_exclusion(name, w) for w in self._global_exclude):
            return None
        best: tuple[int, int, Match] | None = None
        for alias, ing in self._entries:
            pos = name.find(f"{alias} ")  # whole words only: "лук" must not match "луканка"
            if pos < 0:
                continue
            if any(_matches_exclusion(name, _norm(x).strip()) for x in ing.exclude):
                continue
            key = (pos, -len(alias))
            if best is None or key < best[:2]:
                best = (*key, Match(ing, alias.strip()))
        # A name that declares an allergen its ingredient does not carry ("Панирано пилешко филе", "Мед с лешници")
        # is a different product: filed under the plain ingredient it would reach households avoiding that allergen.
        if best and allergens_beyond(raw_name, best[2].ingredient):
            return None
        return best[2] if best else None
