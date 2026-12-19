"""Canonical ingredient dictionary — the single source of truth.

`tools/gen_seed_sql.py` turns this file into the Supabase seed migration, and the
ingredient matcher uses it to map raw supermarket product names to a universal
`ingredient_id`. Every price is normalised to EUR per `base_unit` (kg, l or pc).

Nutrition values are per base unit (per kg / l / piece), rounded, from USDA/EFSA
reference tables. They are used for calorie targeting, not for medical advice.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# EU Regulation 1169/2011, Annex II.
ALLERGENS: list[tuple[str, str, str]] = [
    ("gluten", "Cereals containing gluten", "Зърнени култури, съдържащи глутен"),
    ("crustaceans", "Crustaceans", "Ракообразни"),
    ("eggs", "Eggs", "Яйца"),
    ("fish", "Fish", "Риба"),
    ("peanuts", "Peanuts", "Фъстъци"),
    ("soy", "Soybeans", "Соя"),
    ("milk", "Milk (incl. lactose)", "Мляко (вкл. лактоза)"),
    ("nuts", "Tree nuts", "Ядки"),
    ("celery", "Celery", "Целина"),
    ("mustard", "Mustard", "Синап"),
    ("sesame", "Sesame", "Сусам"),
    ("sulphites", "Sulphur dioxide and sulphites", "Серен диоксид и сулфити"),
    ("lupin", "Lupin", "Лупина"),
    ("molluscs", "Molluscs", "Мекотели"),
]

CHAINS: list[tuple[str, str, str | None, str | None]] = [
    # code, display name, prefix of the retailer's CSV in the KZP daily archive, website
    ("lidl", "Lidl", "Лидл България", "https://www.lidl.bg"),
    ("kaufland", "Kaufland", "Кауфланд", "https://www.kaufland.bg"),
    ("billa", "BILLA", "БИЛЛА", "https://www.billa.bg"),
    ("metro", "METRO", "Метро България", "https://www.metro.bg"),
    ("fantastico", "Fantastico", "ФАНТАСТИКО", "https://www.fantastico.bg"),
    ("tmarket", "T Market", "T Market", "https://www.tmarket.bg"),
    ("cba", "CBA", "Бурлекс (ЦБА", "https://www.cba.bg"),
    ("minimart", "Минимарт", "МИНИМАРТ", None),
    ("patsoni", "Пацони", "ПАЦОНИ", None),
    ("kome", "Коме", "КОМЕ СВА", None),
]

# Words that mean the product is a processed derivative, not the raw ingredient
# ("картофен чипс" is not potatoes, "ябълков сок" is not apples).
GLOBAL_EXCLUDE: list[str] = [
    "чипс", "вафл", "бонбон", "шоколад", "дъвк", "сок", "нектар", "напитк", "сироп",
    "аромат", "вкус на", "с вкус", "пица", "сандвич", "бургер", "крем за", "шампоан",
    "сапун", "препарат", "храна за", "котк", "куче", "кучета", "семена за", "разсад",
    "салата с", "готов", "шпек", "филе елена", "надениц", "суджук", "пастет", "бекон", "вино", "мерло", "бира", "ракия", "снакс", "крекер", "бискв", "био пюре", "детско пюре", "баниц", "кроасан", "пърленк", "погач", "варен", "кюфт", "мусака", "сарма", "зъб", "colgate", "aquafresh", "кекс", "торта", "десерт",
    "chips", "juice", "flavour", "flavor", "snack", "pet food",
    # Non-food goods and prepared products whose names contain a standalone food alias.
    "яйце изненада", "яйца изненада", "излюпващо се яйце", "играчк", "съдомиял", "мелничка за",
    "суши", "хайвер", "пауч", "салата боб", "пръчици с", "сушени плодове",
    # Dry cereal labels need a vetted retail identity. This also keeps instant desserts out of milk and rice.
    "грис", "семолина", "качамак", "semolina", "polenta", "cornmeal",
    "за съдове", "bebelan", "gerber", "слънчо пюре", "каша",
]


@dataclass(frozen=True)
class Ingredient:
    id: str
    name_en: str
    name_bg: str
    category: str
    base_unit: str  # kg | l | pc
    shelf_life_days: int
    aliases: tuple[str, ...]
    allergens: tuple[str, ...] = ()
    kcal: float | None = None
    protein: float | None = None
    carbs: float | None = None
    fat: float | None = None
    is_animal: bool = False
    is_meat: bool = False
    is_fish: bool = False
    is_pork: bool = False
    exclude: tuple[str, ...] = field(default=())
    # For packaged goods, supplying identities restricts matching to their exact source and name.
    # An empty tuple keeps a packaged ingredient available to recipes without matching a retail item.
    retail_identities: tuple[tuple[str, str, str, str], ...] | None = None
    allow_name_matching_with_identities: bool = False

    @property
    def perishability(self) -> str:
        return perishability_for(self.shelf_life_days)


def perishability_for(shelf_life_days: int) -> str:
    """high: must be cooked within 24-48 h; medium: within two weeks; stable: pantry."""
    if shelf_life_days <= 3:
        return "high"
    if shelf_life_days <= 14:
        return "medium"
    return "stable"


def _meat(id, en, bg, aliases, kcal, protein, fat, shelf=2, pork=False, exclude=()):
    return Ingredient(id, en, bg, "meat", "kg", shelf, tuple(aliases), (), kcal, protein, 0, fat,
                      is_animal=True, is_meat=True, is_pork=pork,
                      exclude=tuple(exclude) + ("наденица", "колбас", "салам", "кренвирш", "суджук", "луканка", "пастет"))


def _fish(id, en, bg, aliases, kcal, protein, fat, shelf=2, base="kg", exclude=()):
    return Ingredient(id, en, bg, "fish", base, shelf, tuple(aliases), ("fish",), kcal, protein, 0, fat,
                      is_animal=True, is_fish=True, exclude=tuple(exclude))


def _produce(id, en, bg, aliases, kcal, protein, carbs, fat, shelf, base="kg", exclude=(), retail_identities=None):
    return Ingredient(id, en, bg, "produce", base, shelf, tuple(aliases), (), kcal, protein, carbs, fat,
                      exclude=tuple(exclude), retail_identities=retail_identities, allow_name_matching_with_identities=True)


INGREDIENTS: list[Ingredient] = [
    # --- Meat -----------------------------------------------------------------------------
    _meat("chicken_whole", "Whole chicken", "Цяло пиле", ["цяло пиле", "пиле цяло", "пилe цяло", "пиле охладено"], 2150, 186, 150),
    _meat("chicken_breast", "Chicken breast fillet", "Пилешко филе", ["пилешко филе", "пилешки гърди", "пилешко бяло месо", "филе от пилешки гърди"], 1200, 225, 26),
    _meat("chicken_legs", "Chicken legs", "Пилешки бутчета", ["пилешки бутчета", "пилешки бут", "пилешко бутче", "пилешки крака", "пилешко горно бутче", "пилешко долно бутче"], 1900, 180, 130),
    _meat("pork_mince", "Pork mince", "Свинска кайма", ["свинска кайма", "кайма свинска", "кайма от свинско", "pork minced meat", "minced pork", "mince pork"], 2630, 170, 210, shelf=1, pork=True),
    _meat("mixed_mince", "Mixed mince (pork & beef)", "Кайма смес", ["кайма смес", "смесена кайма", "кайма 60/40", "кайма 70/30", "кайма микс"], 2500, 175, 195, shelf=1, pork=True),
    _meat("beef_mince", "Beef mince", "Телешка кайма", ["телешка кайма", "кайма телешка", "говежда кайма", "кайма говежда", "телешко мляно месо"], 2500, 175, 200, shelf=1),
    _meat("pork_neck", "Pork neck", "Свински врат", ["свински врат", "врат свински", "свинска вратна пържола"], 2400, 170, 190, pork=True),
    _meat("pork_shoulder", "Pork shoulder", "Свинска плешка", ["свинска плешка", "плешка свинска", "свинско плешка"], 2300, 175, 175, pork=True),
    _meat("beef_stew", "Beef for stewing", "Телешко за яхния", ["телешко за яхния", "телешко месо", "говеждо месо", "телешки шол"], 2000, 200, 130),
    _meat("turkey_breast", "Turkey breast", "Пуешко филе", ["пуешко филе", "пуешки гърди"], 1150, 240, 15),
    # --- Fish -----------------------------------------------------------------------------
    _fish("mackerel", "Mackerel", "Скумрия", ["скумрия"], 2050, 186, 139, shelf=2, exclude=("консерв", "пушен", "пушена")),
    _fish("hake", "Hake fillet", "Хек", ["хек", "филе хек", "хек филе"], 900, 180, 20, shelf=60, exclude=("панир",)),
    _fish("salmon", "Salmon", "Сьомга", ["сьомга", "филе сьомга"], 2080, 200, 130, shelf=2, exclude=("пушен", "пушена")),
    _fish("tuna_canned", "Canned tuna", "Риба тон консерва", ["риба тон"], 1300, 260, 30, shelf=720,
          exclude=("свежата витрина", "охладен", "замразен", "суров", "прясн")),
    # --- Dairy & eggs -----------------------------------------------------------------------
    Ingredient("milk", "Fresh milk", "Прясно мляко", "dairy", "l", 5,
               ("прясно мляко", "мляко прясно", "краве мляко"), ("milk",), 640, 33, 48, 36, is_animal=True,
               exclude=("шоколадово", "кисело", "сухо мляко", "кондензирано", "растително", "овесено", "соево", "бадемово")),
    Ingredient("yogurt", "Yogurt", "Кисело мляко", "dairy", "kg", 10,
               ("кисело мляко",), ("milk",), 630, 35, 47, 33, is_animal=True, exclude=("плодово", "с плодове")),
    Ingredient("white_cheese", "White brine cheese", "Бяло саламурено сирене", "dairy", "kg", 14,
               ("бяло саламурено сирене", "краве сирене", "сирене краве", "саламурено сирене", "сирене от краве мляко", "сирене"), ("milk",), 2640, 140, 40, 210,
               is_animal=True, exclude=("крема сирене", "топено", "сирене продукт", "имитиращ", "синьо", "плесен", "моцарела",
                                        "пармезан", "чедър", "рокфор", "горгонзола", "крем сирене", "сирене бри",
                                        "грана падано", "меко сирене", "с трюфел", "с черен чесън", "песто")),
    Ingredient("kashkaval", "Kashkaval (yellow cheese)", "Кашкавал", "dairy", "kg", 21,
               ("кашкавал", "кашк"), ("milk",), 3500, 250, 10, 270, is_animal=True, exclude=("имитиращ", "продукт")),
    Ingredient("butter", "Butter", "Краве масло", "dairy", "kg", 30,
               ("краве масло", "масло краве", "масло 82", "масло 80", "масло без сол", "масло със сол", "масло с морска сол", "датско масло"), ("milk",), 7170, 9, 1, 810, is_animal=True,
               exclude=("фъстъчено", "слънчогледово", "зехтин", "растително", "маргарин", "олио", "кокосово", "маслинов", "сусамово", "какаово")),
    Ingredient("cream", "Cooking cream", "Сметана", "dairy", "l", 10,
               ("сметана", "готварска сметана"), ("milk",), 2000, 25, 35, 200, is_animal=True,
               exclude=("растителна", "сладкарска", "спрей")),
    Ingredient("cottage_cheese", "Cottage cheese", "Извара", "dairy", "kg", 7,
               ("извара",), ("milk",), 980, 110, 34, 43, is_animal=True),
    Ingredient("eggs", "Eggs", "Яйца", "eggs", "pc", 21,
               ("яйца", "яйце"), ("eggs",), 72, 6.3, 0.4, 4.8, is_animal=True,
               exclude=("шоколадово", "киндер", "паста с яйца")),
    # --- Bakery & grains ---------------------------------------------------------------------
    Ingredient("flour", "Wheat flour", "Брашно", "grains", "kg", 240,
               ("брашно", "пшенично брашно", "брашно тип 500"), ("gluten",), 3640, 100, 760, 10,
               exclude=("царевич", "оризов", "без глутен", "безглутен")),
    # Nutrition is per dry kg. Neither online listing establishes a price for a physical branch.
    Ingredient("cornmeal", "Maize grits for polenta", "Царевичен грис за качамак", "grains", "kg", 180,
               ("царевичен грис за качамак", "maize grits for polenta", "царевичен грис"), (),
               3610, 88, 770, 10, retail_identities=()),
    Ingredient("wheat_semolina", "Wheat semolina", "Пшеничен грис", "grains", "kg", 180,
               ("пшеничен грис", "wheat semolina"), ("gluten",), 3380, 101, 716, 8, retail_identities=()),
    # Raw chilled sheets. Nutrients per kg from the Sofia Mel label; maximum two shopping days
    # is a conservative planning rule. The package's use-by date remains authoritative.
    Ingredient("filo_pastry", "Plain wheat filo sheets", "Фини пшенични кори", "grains", "kg", 2,
               ("фини пшенични кори", "plain wheat filo sheets"), ("gluten",), 2900, 80, 630, 7,
               retail_identities=(("kaufland", "kzp_open_data", "20770301", "София Мел финни кори 470г"),)),
    Ingredient("fresh_yeast", "Fresh yeast", "Прясна мая", "grains", "kg", 14,
               ("прясна мая", "мая прясна", "мая за хляб"), (), 1050, 84, 180, 19),
    Ingredient("dry_yeast", "Dry yeast", "Суха мая", "grains", "kg", 365,
               ("суха мая", "мая суха"), (), 3250, 400, 410, 76),
    Ingredient("baking_powder", "Baking powder", "Бакпулвер", "grains", "kg", 365,
               ("бакпулвер",), (), 530, 0, 280, 0),
    Ingredient("bread_white", "White bread", "Бял хляб", "bakery", "kg", 3,
               ("бял хляб", "хляб бял", "хляб добруджа", "типов хляб"), ("gluten",), 2650, 90, 490, 32,
               exclude=("сухар", "галет", "тост")),
    Ingredient("bread_wholegrain", "Wholegrain bread", "Пълнозърнест хляб", "bakery", "kg", 4,
               ("пълнозърнест хляб", "ръжен хляб", "хляб пълнозърнест", "хляб с лимец", "хляб ръжен"), ("gluten",), 2470, 130, 410, 34,
               exclude=("сухар", "галет")),
    Ingredient("rice", "Rice", "Ориз", "grains", "kg", 540,
               ("ориз",), (), 3600, 70, 790, 6, exclude=("оризов", "вафл", "бисквит")),
    Ingredient("pasta", "Pasta", "Паста", "grains", "kg", 540,
               ("спагети", "макарони", "паста", "фусили", "пене", "талятели"), ("gluten",), 3710, 130, 750, 15,
               exclude=("доматена паста", "паста за зъби", "фъстъчена паста", "сусамова паста", "лешникова паста",
                        "суха паста", "сос", "песто")),
    Ingredient("oats", "Rolled oats", "Овесени ядки", "grains", "kg", 365,
               ("овесени ядки", "овесени трици", "овес"), ("gluten",), 3790, 130, 680, 65, exclude=("бисквит", "напитка", "мляко")),
    Ingredient("bulgur", "Bulgur", "Булгур", "grains", "kg", 365,
               ("булгур",), ("gluten",), 3420, 120, 760, 13),
    Ingredient("lentils", "Lentils", "Леща", "legumes", "kg", 540,
               ("леща",), (), 3530, 250, 600, 11, exclude=("консерв",)),
    Ingredient("dry_beans", "Dry beans", "Зрял боб", "legumes", "kg", 540,
               ("бял боб", "боб зрял", "боб бял", "боб смилянски", "червен боб", "боб"), (), 3330, 230, 600, 9,
               exclude=("зелен боб", "конс", "в доматен сос", "чушки", "буркан", "онт", "сос", "със зеленч")),
    Ingredient("chickpeas", "Chickpeas", "Нахут", "legumes", "kg", 540,
               ("нахут",), (), 3640, 190, 610, 60, exclude=("хумус", "киноа", "салата")),
    # --- Produce ----------------------------------------------------------------------------
    _produce("potatoes", "Potatoes", "Картофи", ["картофи", "картоф "], 770, 20, 170, 1, 30,
             exclude=("пюре", "фрай", "замразени", "картофки", "картофи сладки", "сладки картофи", "сладък картоф")),
    _produce("onions", "Onions", "Лук", ["жълт лук", "лук кромид", "кромид лук", "червен лук", "лук"], 400, 11, 93, 1, 30,
             exclude=("пресен лук", "зелен лук", "праз", "чесън", "лучен", "чипс", "пържен")),
    _produce("garlic", "Garlic", "Чесън", ["чесън"], 1490, 64, 330, 5, 60,
             exclude=("чеснов", "на прах", "гранулиран", "сос", "сирене")),
    _produce("carrots", "Carrots", "Моркови", ["моркови", "морков"], 410, 9, 96, 2, 21, exclude=("салата",)),
    _produce("cabbage", "Cabbage", "Зеле", ["зеле", "главесто зеле", "бяло зеле"], 250, 13, 58, 1, 21,
             exclude=("кисело зеле", "брюкселско", "китайско", "салата")),
    _produce("tomatoes", "Tomatoes", "Домати", ["домати", "домат"], 180, 9, 39, 2, 6,
             exclude=("доматено", "конс", "сушени", "чери в буркан", "пелати", "сок", "кетчуп", "сос", "пюре", "пасиран", "белени", "белен", "нарязани", "рязани", "кубч", "небелени", "passata", "цели")),
    _produce("cucumbers", "Cucumbers", "Краставици", ["краставици", "краставица"], 150, 7, 36, 1, 6, exclude=("кисели", "корнишон", "туршия")),
    _produce("peppers", "Peppers", "Чушки", ["чушки", "чушка", "пипер червен", "капия"], 270, 10, 60, 3, 7,
             exclude=("печен", "буркан", "маслини", "лютеница", "сушени", "червен пипер млян", "смлян", "чили", "люти", "лют ")),
    _produce("zucchini", "Zucchini", "Тиквички", ["тиквички", "тиквичка"], 170, 12, 31, 3, 7),
    _produce("spinach", "Spinach", "Спанак", ["спанак"], 230, 29, 36, 4, 3, exclude=("замразен",)),
    _produce("lettuce", "Lettuce", "Маруля", ["маруля", "айсберг", "зелена салата"], 150, 14, 29, 2, 4, base="pc"),
    _produce("leeks", "Leeks", "Праз", ["праз", "праз лук"], 610, 15, 140, 3, 10),
    _produce("mushrooms", "Mushrooms", "Гъби печурки", ["печурки", "гъби пресни", "кафяви печурки", "бели печурки"], 220, 31, 33, 3, 4,
             exclude=("консерв", "буркан", "мариновани", "сушени"),
             retail_identities=(("kaufland", "kzp_open_data", "09700203", "Гъби печурка кг"),
                                ("cba", "kzp_open_data", "84004", "ГЪБИ ПЕЧУРКА БЯЛА КГ"),
                                ("cba", "kzp_open_data", "89004", "ГЪБИ ПЕЧУРКА БЯЛА КГ"),
                                ("kome", "kzp_open_data", "019272", "гъби печурка кг"))),
    _produce("pumpkin", "Pumpkin", "Тиква", ["тиква", "тиква тиква"], 260, 10, 65, 1, 30, exclude=("тиквички", "тиквено", "семк")),
    _produce("apples", "Apples", "Ябълки", ["ябълки", "ябълка"], 520, 3, 140, 2, 30,
             exclude=("оцет", "пюре", "сушени", "райска ябълка", "райски ябълки", "земна ябълка", "земни ябълки")),
    _produce("bananas", "Bananas", "Банани", ["банани", "банан"], 890, 11, 230, 3, 5, exclude=("сушен", "чипс")),
    _produce("oranges", "Oranges", "Портокали", ["портокали", "портокал"], 470, 9, 120, 1, 14, exclude=("сок", "конфитюр")),
    _produce("lemons", "Lemons", "Лимони", ["лимони", "лимон"], 290, 11, 93, 3, 21,
             exclude=("лимонов", "лимонада", "сок", "лимонтозу", "резанка", "чай")),
    # --- Frozen -----------------------------------------------------------------------------
    Ingredient("frozen_peas", "Frozen peas", "Замразен грах", "frozen", "kg", 180,
               ("замразен грах", "грах замразен", "грах"), (), 810, 54, 145, 4, exclude=("консерв", "буркан", "нахут")),
    Ingredient("frozen_mixed_veg", "Frozen mixed vegetables", "Замразени зеленчуци микс", "frozen", "kg", 180,
               ("зеленчуков микс", "зеленчукова смес", "замразени зеленчуци", "мексиканска смес", "селска смес"), (), 650, 30, 130, 5),
    Ingredient("frozen_spinach", "Frozen spinach", "Замразен спанак", "frozen", "kg", 180,
               ("замразен спанак", "спанак замразен"), (), 230, 29, 36, 4),
    # --- Pantry -----------------------------------------------------------------------------
    Ingredient("sunflower_oil", "Sunflower oil", "Слънчогледово олио", "pantry", "l", 365,
               ("слънчогледово олио", "олио"), (), 8840, 0, 0, 1000, exclude=("маслини", "спрей")),
    Ingredient("olive_oil", "Olive oil", "Зехтин", "pantry", "l", 540,
               ("зехтин", "маслиново масло", "olive oil"), (), 8840, 0, 0, 1000, exclude=("маслини в", "спрей")),
    Ingredient("sugar", "Sugar", "Захар", "pantry", "kg", 720,
               ("захар", "кристална захар"), (), 3870, 0, 1000, 0, exclude=("без захар", "захарни", "пудра", "ванилова")),
    Ingredient("salt", "Salt", "Сол", "pantry", "kg", 1800,
               ("готварска сол", "сол йодирана", "морска сол", "сол "), (), 0, 0, 0, 0, exclude=("солен", "солети", "фъстъци", "без сол", "със сол", "с морска сол", "масло")),
    Ingredient("tomato_passata", "Tomato passata / paste", "Доматено пюре", "pantry", "kg", 365,
               ("доматено пюре", "домат пюре", "пасирани домати", "пасата", "pasata", "доматена паста", "доматен концентрат"), (), 380, 15, 75, 2),
    Ingredient("canned_tomatoes", "Canned tomatoes", "Домати консерва", "pantry", "kg", 540,
               ("белени домати", "пелати", "домати консерва", "нарязани домати", "домати нарязани", "домати на кубчета", "домати кубче", "домати бел кубч", "белен домати", "домати цели", "домати рязани"), (), 320, 16, 60, 3),
    Ingredient("honey", "Honey", "Мед", "pantry", "kg", 720,
               ("пчелен мед", "мед "), (), 3040, 3, 820, 0, exclude=("медена", "меденки", "медовина")),
    Ingredient("vinegar", "Vinegar", "Оцет", "pantry", "l", 720,
               ("оцет",), ("sulphites",), 180, 0, 1, 0),
    Ingredient("paprika", "Ground paprika", "Червен пипер", "pantry", "kg", 365,
               ("червен пипер", "пипер червен млян", "паприка"), (), 2820, 140, 540, 130),
    Ingredient("black_pepper", "Black pepper", "Черен пипер", "pantry", "kg", 720,
               ("черен пипер",), (), 2510, 100, 640, 33),
    # Representative EU-label nutrients for pure ground cinnamon (METRO Chef, 27 May 2025).
    # Packaged spices may carry cross-contact warnings. No unreviewed SKU receives this match.
    Ingredient("cinnamon", "Ground cinnamon", "Мляна канела", "pantry", "kg", 365,
               ("мляна канела", "смляна канела", "ground cinnamon"), (), 2030, 30, 170, 5,
               retail_identities=()),
    Ingredient("walnuts", "Walnuts", "Орехи", "pantry", "kg", 180,
               ("орехи", "орехови ядки", "орех"), ("nuts",), 6540, 150, 140, 650, exclude=("шоколад", "орехова")),
    # --- Deli, ready-to-eat and condiments (composed meals: "руска салата със салам, лютеница и хляб") ------
    Ingredient("salami", "Salami", "Салам", "deli", "kg", 21,
               ("салам",), (), 3300, 140, 20, 290, is_animal=True, is_meat=True, is_pork=True,
               exclude=("салата", "саламура", "саламурено")),
    Ingredient("ham", "Ham", "Шунка", "deli", "kg", 10,
               ("шунка",), (), 1100, 180, 15, 40, is_animal=True, is_meat=True, is_pork=True),
    Ingredient("frankfurters", "Frankfurters", "Кренвирши", "deli", "kg", 14,
               ("кренвирши", "кренвирш"), (), 2600, 120, 30, 220, is_animal=True, is_meat=True, is_pork=True),
    Ingredient("lukanka", "Lukanka (dry sausage)", "Луканка", "deli", "kg", 60,
               ("луканка",), (), 4300, 240, 10, 360, is_animal=True, is_meat=True, is_pork=True),
    Ingredient("kebapcheta", "Kebapcheta", "Кебапчета", "meat", "kg", 2,
               ("кебапчета", "кебапче"), (), 2600, 160, 5, 210, is_animal=True, is_meat=True, is_pork=True),
    Ingredient("lutenitsa", "Lyutenitsa (pepper relish)", "Лютеница", "pantry", "kg", 180,
               ("лютеница",), (), 900, 20, 150, 25),
    Ingredient("olives", "Olives", "Маслини", "pantry", "kg", 365,
               ("маслини",), (), 1500, 10, 40, 150, exclude=("масло", "паста от", "бадем", "гръцка салата")),
    Ingredient("pickles", "Pickled gherkins", "Кисели краставички", "pantry", "kg", 365,
               ("кисели краставички", "корнишони"), (), 120, 5, 20, 2),
    Ingredient("mayonnaise", "Mayonnaise", "Майонеза", "pantry", "kg", 90,
               ("майонеза",), ("eggs",), 6800, 10, 30, 750, is_animal=True, exclude=("сос", "дресинг")),
    Ingredient("tofu", "Tofu", "Тофу", "plant_protein", "kg", 21,
               ("тофу",), ("soy",), 1440, 170, 30, 90),
]


def by_id() -> dict[str, Ingredient]:
    return {i.id: i for i in INGREDIENTS}
