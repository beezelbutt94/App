"""Allergens a product name declares, checked before a product is filed under an ingredient.

ALLERGEN_KEYWORDS mirrors backend/src/domain/safety.ts (tests/test_allergens.py keeps the two lists equal). A keyword
matches at the start of a word ("рак" matches "раци", not "крака"); a trailing "#" makes it a whole word.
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
    ),
    "crustaceans": ("скарид", "рак", "раци", "омар", "лангуст", "shrimp", "prawn", "crab", "lobster"),
    "eggs": ("яйц", "яйчн", "майонез", "омлет", "egg", "mayonnaise", "omelet", "meringue"),
    "fish": (
        "риба",
        "рибн",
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
    "peanuts": ("фъстъчено масло", "фъстъци", "фъстък", "peanut"),
    "soy": ("соя", "соев", "тофу", "едамаме", "soy", "tofu", "edamame"),
    "milk": (
        "мляко",
        "млечн",
        "сирене",
        "кашкавал",
        "краве масло",
        "сметана",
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
    "mustard": ("синап", "горчица", "mustard"),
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


def declared_allergens(text: str) -> set[str]:
    """The allergens whose keywords appear in a product or ingredient name."""
    lowered = _OAT_FLAKES.sub(r"\1 зърна", text.lower())
    return {allergen for allergen, patterns in _PATTERNS.items() if any(p.search(lowered) for p in patterns)}


def allergens_beyond(product_name: str, ingredient: Ingredient) -> set[str]:
    """Allergens a product's name declares that its ingredient neither carries nor names itself.

    "Хляб с орехи" filed as plain bread declares nuts; "Кокосово мляко" filed as coconut milk declares nothing extra.
    """
    own = declared_allergens(f"{ingredient.name_bg} {ingredient.name_en}") | set(ingredient.allergens)
    return declared_allergens(product_name) - own
