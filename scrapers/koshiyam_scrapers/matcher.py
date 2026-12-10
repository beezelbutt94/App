"""Map raw product names to canonical ingredient ids using the alias dictionary."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from .catalog_data import GLOBAL_EXCLUDE, INGREDIENTS, Ingredient

# Latin letters that look Cyrillic; retailer data often mixes them ("Kaшкавал", "OHT").
_HOMOGLYPHS = str.maketrans("aeopcxkmthby", "аеорсхкмтнву")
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



# Production mismatches from 6 December 2026. Block the retailer code
# even if a later label drops the composite or non-food description.
_BLOCKED = {
    ("metro", "265090001001"),
    ("kaufland", "01003460"),
    ("metro", "343640001001"),
    ("kome", "266696"),
    ("billa", "38950959"),
    ("fantastico", "123531"),
    ("kaufland", "00087686"),
    ("kaufland", "00088295"),
    ("kaufland", "0dea977b27d61f91"),
    ("kaufland", "20614511"),
    ("kaufland", "20614533"),
    ("kaufland", "20727140"),
    ("kaufland", "flyer:20605300"),
    ("kome", "260434"),
    ("kome", "264320"),
    ("lidl", "7210322"),
    ("billa", "38902673"),
    ("billa", "38918737"),
    ("billa", "38924246"),
    ("billa", "38928168"),
    ("billa", "38950073"),
    ("cba", "822603"),
    ("fantastico", "030682"),
    ("fantastico", "030816"),
    ("fantastico", "034517"),
    ("fantastico", "049194"),
    ("fantastico", "049195"),
    ("kaufland", "00010285"),
    ("kaufland", "00013697"),
    ("kaufland", "00027206"),
    ("kaufland", "00028610"),
    ("kaufland", "00028611"),
    ("kaufland", "00028612"),
    ("kaufland", "00028615"),
    ("kaufland", "00041036"),
    ("kaufland", "00076864"),
    ("kaufland", "00092553"),
    ("kaufland", "00107554"),
    ("kaufland", "00112741"),
    ("kaufland", "01004287"),
    ("kaufland", "04300891"),
    ("kaufland", "04803240"),
    ("kaufland", "20326637"),
    ("kaufland", "20349069"),
    ("kaufland", "20615078"),
    ("kaufland", "20664205"),
    ("kaufland", "20664206"),
    ("kaufland", "20664412"),
    ("kaufland", "20671758"),
    ("kaufland", "20751161"),
    ("kaufland", "20771319"),
    ("kaufland", "20817596"),
    ("kaufland", "20837132"),
    ("metro", "341714001001"),
    ("tmarket", "1093509"),
}
_NON_STAPLE = re.compile(
    r"почиства|съдомиял|препарат|пр\s*\.\s*съд|детергент|детско меню|шампоан|паниран"
    r"|detergent|cleansing|cleaning|breaded|baby food|кърпи|салфетк|hankies|frosch|бебелан|plasmon|wipes|astera|астера|sensodyne|dental|elmex|par[оo]dont|whitening|oral.b|зъб|toothpaste|colgate|aquafresh"
)
_FRESH = {"oranges", "onions", "peppers", "cucumbers", "potatoes", "bananas", "lemons", "carrots", "apples"}
_PLAIN = {
    "apples", "bananas", "carrots", "cabbage", "cucumbers", "garlic", "lemons",
    "lettuce", "mushrooms", "onions", "oranges", "potatoes", "pumpkin", "spinach",
    "tomatoes", "zucchini", "frozen_peas", "peppers", "leeks", "honey", "bulgur", "dry_beans",
}
_PREPARED = re.compile(r"(?:^|[ .])(?:с|със|with)(?:[ .]|$)|колбас|мортадел|сланин|пуешк|свинск|пилешк|кълцан|сос |разядк|постни|чай |веро |крем |печена|сушен|торта|бисквит|ш-н|tea |sausage|lard")
_FORM = {
    "peppers": re.compile(r"чушк|капия|пипер|pepper"),
    "leeks": re.compile(r"праз|leek"),
    "honey": re.compile(r"пчелен мед|^мед(?: |$)|honey"),
    "bulgur": re.compile(r"булгур|bulgur"),
    "frozen_peas": re.compile(r"замразен|frozen"),
    "pickles": re.compile(r"кисели|маринован|pickl"),
    "dry_beans": re.compile(r"сух|dry|(?:1|0[.,]5)\s*(?:кг|kg)|(?:500|1000)\s*(?:г|g)"),
}
_PASTE = re.compile(r"дом(?:ат|\.)|маслин|tomato|olive|суха паста|[0-9]\s*(?:мл|ml)")
_DRY = {"dry_beans", "lentils", "chickpeas", "rice", "pasta"}


def rejected_identity(ingredient_id: str | None, raw_name: str, chain: str = "", code: str = "") -> bool:
    """Identical veto for dictionary, cached AI and manual mappings."""
    if (chain, code) in _BLOCKED:
        return True
    name = unicodedata.normalize("NFKC", raw_name).casefold()
    if ingredient_id == "pasta" and _PASTE.search(name):
        return True
    if ingredient_id in _FRESH and re.search(r"[0-9]\s*(?:ml|мл|l|л)(?![a-zа-я])", name):
        return True
    if ingredient_id in _PLAIN and _PREPARED.search(name):
        return True
    if ingredient_id in _FORM and not _FORM[ingredient_id].search(name):
        return True
    if not name.strip() or _NON_STAPLE.search(name) or re.search(r"hipp|[0-9]м\+|[0-9]\+м", name):
        return True
    if re.search(r"баничк|баниц|б-ца|banitsa", name) and (ingredient_id != "filo_pastry" or "кори за баница" not in name):
        return True
    if re.search(r"пюре|puree|purée", name):
        return ingredient_id != "tomato_passata" or not re.search(r"^500мл домат\.пюре 7% philicon$|домат(?:ено)?\s+пюре|tomato\s+pur[eé]e", name)
    return ingredient_id in _DRY and re.search(r"варен|консерв|cooked|boiled|canned", name) is not None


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
    "клуб". Ambiguous or unknown names return None and are left for the AI structurer.
    """

    def __init__(self, ingredients: list[Ingredient] | None = None) -> None:
        self._entries: list[tuple[str, Ingredient]] = []
        self._retail: dict[tuple[str, str, str, str], Ingredient] = {}
        for ing in ingredients or INGREDIENTS:
            if ing.retail_identities is not None:
                for chain, source, code, label in ing.retail_identities:
                    self._retail[(chain, source, code, " ".join(label.casefold().split()))] = ing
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
            return None if rejected_identity(retail.id, raw_name, chain, code) else Match(retail, label)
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
        if not best or rejected_identity(best[2].ingredient.id, raw_name, chain, code):
            return None
        return best[2]
