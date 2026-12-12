#!/usr/bin/env python3
"""Build a small, auditable KoShiYam snapshot from the pinned ANSES-Ciqual workbook."""
import argparse
import hashlib
import json
import math
import re
from pathlib import Path

from openpyxl import load_workbook

SHA256 = "2c3495c8136d17356c50db410918da2102cb28096cb497c9cdf83c5f8ecb10ba"
# 2025 English workbook, "food composition" sheet. All values are per 100 g edible food.
COLUMNS = dict(zip(
    ("energy_kj energy_kcal protein carbs fat sugars fructose glucose lactose starch fibre polyols "
     "saturates monounsaturates polyunsaturates ala epa dha cholesterol salt calcium chloride copper "
     "iron iodine magnesium manganese phosphorus potassium selenium sodium zinc vitamin_a "
     "beta_carotene vitamin_d vitamin_e vitamin_k1 vitamin_k2 vitamin_c vitamin_b1 vitamin_b2 "
     "vitamin_b3 vitamin_b5 vitamin_b6 folate vitamin_b12").split(),
    (9,10,15,16,17,18,19,21,22,25,26,27,31,32,33,44,46,47,48,49,50,51,52,53,54,55,56,57,58,59,
     60,61,62,64,65,68,70,71,72,73,74,75,76,77,79,82),
    strict=True,
))

# These are reference matches for generic catalogue IDs, never matches to actual retail packs.
# Keep unspecified mixtures and baby-food SKUs out unless their basis is known.
# Chicken legs use the edible record only with a reviewed recipe-specific yield.
FOOD_CODES = {
    "apples": 13039, "baking_powder": 11046, "bananas": 13005, "beef_mince": 6254, "beef_stew": 6231,
    "black_pepper": 11015, "bread_white": 7002, "bread_wholegrain": 7110, "bulgur": 9690, "butter": 16400,
    "cabbage": 20116, "canned_tomatoes": 20137, "carrots": 20009, "chicken_breast": 36017, "chicken_legs": 36002,
    "chickpeas": 20516, "cinnamon": 11025, "cottage_cheese": 19646,
    "cream": 19436, "cucumbers": 20019, "dill": 11093, "dry_beans": 20501, "dry_yeast": 11045,
    "eggplant": 20053, "eggs": 22000, "flour": 9436, "fresh_yeast": 11010,
    "frozen_mixed_veg": 20101, "frozen_peas": 20084, "frozen_spinach": 20083, "garlic": 11000,
    "frankfurters": 30134, "hake": 26044, "ham": 28900, "honey": 31008, "leeks": 20039,
    "lemons": 13009, "lentils": 20359, "lettuce": 20031, "mackerel": 26051,
    "mayonnaise": 11054, "milk": 19016, "mushrooms": 20056, "oats": 32140, "olive_oil": 17270,
    "olives": 13032, "onions": 20034, "oranges": 13034, "paprika": 11049, "parsley": 11014,
    "pasta": 9810, "pears": 13037, "peppers": 20041, "pickles": 11004, "pork_shoulder": 28009,
    "potatoes": 4008, "pumpkin": 20166, "rice": 9100, "salami": 30351, "salmon": 26036, "salt": 11017,
    "spinach": 20059, "sugar": 31016, "sunflower_oil": 17440, "tofu": 20904, "tomato_passata": 20170,
    "tomatoes": 20385, "tuna_canned": 26039, "turkey_breast": 36304, "vinegar": 11018,
    "walnuts": 15005, "yogurt": 19600, "zucchini": 20020,
}

def amount(raw):
    if raw is None:
        return None
    value = str(raw).strip().lower().replace(",", ".")
    if value in ("", "-", "nd", "na"):
        return None
    if value in ("trace", "traces"):
        return "trace"
    bounded = value.startswith("<")
    candidate = value.lstrip("<").strip()
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", candidate):
        raise ValueError(f"Unrecognized CIQUAL nutrient value {raw!r}")
    numeric = float(candidate)
    if not math.isfinite(numeric):
        raise ValueError(f"Nonfinite CIQUAL nutrient value {raw!r}")
    return f"<{candidate}" if bounded else numeric


def build(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unexpected workbook. Use the exact ANSES-Ciqual 2025 English release in the nutrition documentation.")
    sheet = load_workbook(path, read_only=True, data_only=True)["food composition"]
    wanted = {str(code) for code in FOOD_CODES.values()}
    rows = {r[6]: r for r in sheet.iter_rows(min_row=2, values_only=True) if r[6] in wanted}
    if set(rows) != wanted:
        raise ValueError("One or more reviewed food codes are missing")
    result = {}
    for key, code in sorted(FOOD_CODES.items()):
        row = rows[str(code)]
        nutrients = {nutrient: value for nutrient, col in COLUMNS.items() if (value := amount(row[col])) is not None}
        # EU 1169/2011 salt equivalent = sodium x 2.5. Convert milligrams to grams.
        if "salt" not in nutrients and isinstance(nutrients.get("sodium"), float):
            nutrients["salt"] = round(nutrients["sodium"] * 0.0025, 6)
        # Total unweighted folate is intrinsic folate + folic acid. Never substitute DFE, which is weighted.
        intrinsic, added = amount(row[80]), amount(row[81])
        if "folate" not in nutrients and isinstance(intrinsic, float) and isinstance(added, float):
            nutrients["folate"] = round(intrinsic + added, 6)
        # Generic recipe salt might be iodized; the unfortified sample cannot settle this.
        if key == "salt":
            nutrients.pop("iodine", None)
        result[key] = {"code": code, "food": " ".join(row[7].split()), "per100g": nutrients}
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1] / "content/nutrition/ciqual-2025.json")
    args = parser.parse_args()
    profiles = build(args.workbook)
    rows = [f"  {json.dumps(key)}: {json.dumps(row, ensure_ascii=False, separators=(',', ':'))}" for key, row in profiles.items()]
    args.out.write_text("{\n" + ",\n".join(rows) + "\n}\n", encoding="utf-8")
    print(f"Imported {len(profiles)} reviewed KoShiYam mappings")
