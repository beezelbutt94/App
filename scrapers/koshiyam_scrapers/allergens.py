"""Allergens a product name declares, checked before a product is filed under an ingredient.

The keywords, the benign phrases and the look-alike letters mirror backend/src/domain/safety.ts: tests/test_allergens.py
keeps the lists equal and reads the same example names as the backend's own tests. A keyword matches at the start of a
word ("рак" matches "раци", not "крака"); a trailing "#" makes it a whole word.
"""

from __future__ import annotations

import re

from .catalog_data import Ingredient

ALLERGEN_KEYWORDS: dict[str, tuple[str, ...]] = {
    "gluten": (
        "брашно",
        "хляб",
        "паста",
        "спагети",
        "макарони",
        "булгур",
        "овес",
        "овесени",
        "пшени",
        "ечемик",
        "ръж",
        "грис",
        "кус-кус",
        "кускус",
        "кори",
        "галет",
        "тесто",
        "питк",
        "палачинк",
        "мекиц",
        "баниц",
        "фиде",
        "юфка",
        "сухар",
        "бисквит",
        "кекс",
        "пене",
        "фусили",
        "талятели",
        "лазаня",
        "flour",
        "bread",
        "pasta",
        "spaghetti",
        "macaroni",
        "noodle",
        "penne",
        "fusilli",
        "lasagn",
        "dough",
        "pastry",
        "pita",
        "tortilla",
        "pancake",
        "crumb",
        "biscuit",
        "cake",
        "wheat",
        "barley",
        "rye",
        "oats",
        "bulgur",
        "couscous",
        "semolina",
        "козунак",
        "тутманик",
        "погач",
        "кифл",
        "геврек",
        "пица",
        "кроасан",
        "pizza",
        "croissant",
        "панир",
        "пане#",
        "мюсли",
        "гранол",
        "корнфлейкс",
        "зърнена закуска",
        "breaded",
        "muesli",
        "granola",
        "cornflake",
        "хлеб",
        "тестен",
        "ечемич",
        "шницел",
        "нъгет",
    ),
    "crustaceans": ("скарид", "рак", "раци", "омар", "лангуст", "shrimp", "prawn", "crab", "lobster"),
    "eggs": (
        "яйц",
        "яйчн",
        "яйчен",
        "жълтък",
        "жълтъц",
        "белтък",
        "белтъц",
        "майонез",
        "омлет",
        "egg",
        "mayonnaise",
        "omelet",
        "meringue",
    ),
    "fish": (
        "риба",
        "риби#",
        "рибн",
        "рибе",
        "скумри",
        "хек",
        "сьомг",
        "риба тон",
        "аншоа",
        "сардин",
        "цаца",
        "шаран",
        "пъстърв",
        "треск",
        "лаврак",
        "ципур",
        "херинг",
        "калкан",
        "пангасиус",
        "тилапи",
        "fish",
        "mackerel",
        "hake",
        "salmon",
        "tuna",
        "anchov",
        "sardine",
        "carp#",
        "trout",
        "cod#",
        "codfish",
        "herring",
        "sea bass",
        "seabass",
        "bream",
        "pollock",
        "tilapia",
        "pangasius",
        "turbot",
    ),
    "peanuts": ("фъстъчено масло", "фъстъци", "фъстък", "фъстъч", "peanut"),
    "soy": ("соя", "соев", "тофу", "едамаме", "soy", "tofu", "edamame"),
    "milk": (
        "мляко",
        "млечн",
        "млечен",
        "сирене",
        "кашкавал",
        "краве масло",
        "сметана",
        "сметанов",
        "извара",
        "йогурт",
        "моцарела",
        "пармезан",
        "айрян",
        "кефир",
        "мътеница",
        "суроватк",
        "milk",
        "cheese",
        "butter",
        "cream",
        "yogurt",
        "yoghurt",
        "dairy",
        "mozzarella",
        "parmesan",
        "kefir",
        "ayran",
        "whey",
        "ghee",
    ),
    "nuts": (
        "орех",
        "бадем",
        "лешни",
        "кашу",
        "шам фъстъ",
        "пекан",
        "макадамия",
        "ядк",
        "walnut",
        "almond",
        "hazelnut",
        "cashew",
        "pistachio",
        "pecan",
        "macadamia",
        "nut#",
        "nuts#",
    ),
    "celery": ("целина", "celery", "celeriac"),
    "mustard": ("синап", "горчица", "горчич", "mustard"),
    "sesame": ("сусам", "тахан", "sesame", "tahini"),
    "sulphites": ("вино", "сушени кайсии", "wine", "sulphite", "sulfite"),
    "lupin": ("лупина", "lupin"),
    "molluscs": (
        "миди",
        "калмар",
        "октопод",
        "сепия",
        "охлюв",
        "mussel",
        "squid",
        "octopus",
        "clam",
        "oyster",
        "snail",
    ),
}

_LETTER_BEFORE = r"(?<![^\W\d_])"
_LETTER_AFTER = r"(?![^\W\d_])"
_PATTERNS: dict[str, list[re.Pattern[str]]] = {
    allergen: [
        re.compile(_LETTER_BEFORE + re.escape(word.removesuffix("#")) + (_LETTER_AFTER if word.endswith("#") else ""))
        for word in words
    ]
    for allergen, words in ALLERGEN_KEYWORDS.items()
}
# "Овесени ядки" are oat flakes, not nuts: they still read as oats (gluten).
_OAT_FLAKES = re.compile(r"(овесен(?:и|ите))\s+ядки")

# Ordinary food names that hold an allergen word without the allergen: tomato paste is not pasta, bread yeast and
# baking soda are not bread. They are taken out of a name before it is searched; the words around them still count.
NOT_ALLERGENS: tuple[str, ...] = ("доматена паста", "мая за хляб", "хлебна мая", "хлебна сода")
_NOT_ALLERGEN_PATTERNS = [
    re.compile(_LETTER_BEFORE + r"\s+".join(re.escape(part) for part in phrase.split(" ")) + _LETTER_AFTER)
    for phrase in NOT_ALLERGENS
]

# Latin letters that look Cyrillic; retail feeds mix the two alphabets inside one word ("opexи", "Kaшкавал").
LOOKALIKE_LATIN = "aeopcxkmthby"
LOOKALIKE_CYRILLIC = "аеорсхкмтнву"
_LOOKALIKES = str.maketrans(LOOKALIKE_LATIN, LOOKALIKE_CYRILLIC)
_GLUED_BRAND = re.compile(r"(?<=[a-z])(?=[А-Я])")
_CYRILLIC = re.compile(r"[а-я]")
_WORD = re.compile(r"\S+")


def fold_lookalikes(text: str) -> str:
    """Lower-cased text with a Latin brand split from a capitalised Cyrillic word glued to it ("BillaОрехи") and
    every word that has a Cyrillic letter spelled in Cyrillic only."""
    lowered = _GLUED_BRAND.sub(" ", text).lower()
    return _WORD.sub(lambda m: m.group().translate(_LOOKALIKES) if _CYRILLIC.search(m.group()) else m.group(), lowered)


def _searched(text: str) -> list[str]:
    """The spellings of a name that are searched: as written, and with look-alike letters folded. A hit in either
    counts, so folding can only add hits."""
    spellings = []
    for spelling in dict.fromkeys((text.lower(), fold_lookalikes(text))):
        spelling = _OAT_FLAKES.sub(r"\1 зърна", spelling)
        for phrase in _NOT_ALLERGEN_PATTERNS:
            spelling = phrase.sub(" ", spelling)
        spellings.append(spelling)
    return spellings


def declared_allergens(text: str) -> set[str]:
    """The allergens whose keywords appear in a product or ingredient name."""
    spellings = _searched(text)
    return {
        allergen
        for allergen, patterns in _PATTERNS.items()
        if any(p.search(spelling) for p in patterns for spelling in spellings)
    }


def allergens_beyond(product_name: str, ingredient: Ingredient) -> set[str]:
    """Allergens a product's name declares that its ingredient neither carries nor names itself.

    "Хляб с орехи" filed as plain bread declares nuts; "Кокосово мляко" filed as coconut milk declares nothing extra.
    """
    own = declared_allergens(f"{ingredient.name_bg} {ingredient.name_en}") | set(ingredient.allergens)
    return declared_allergens(product_name) - own
