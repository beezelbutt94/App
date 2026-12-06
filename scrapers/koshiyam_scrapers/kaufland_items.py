"""Separate selected KZP shelf items from colliding legacy flyer codes.

Evidence: kolkostruva.bg/opendata_files/2026-12-04.zip, Kaufland CSV.
https://github.com/beezelbutt94/App/actions/runs/47597472996
These are identities for prices only. They carry no approval for allergens.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class ShelfItem:
    name: str
    ingredient: str
    size: float
    unit: str
    loose: bool = False


# The older rows may refer to different packs. Do not copy their mappings,
# prices, images or manual approvals. Require the entire observed shelf label.
SHELF = {
    "00032993": ShelfItem("Белииса Кашкавал краве мляко 400 г", "kashkaval", 0.4, "kg"),
    "00033315": ShelfItem("Скумрия изчистена, кг", "mackerel", 1, "kg", True),
    "00101214": ShelfItem("Маджаров Прясно мляко 3,6% 1 л", "milk", 1, "l"),
    "00102201": ShelfItem("КФМ Луканка Чановете Макси 500 г", "lukanka", 0.5, "kg"),
    "00203402": ShelfItem("КЕН Шунка 300г", "ham", 0.3, "kg"),
    "00502152": ShelfItem("Пършевица Краве сирене по ЗНП 600гр", "white_cheese", 0.6, "kg"),
    "00600090": ShelfItem("President Краве масло пакет 250 гр", "butter", 0.25, "kg"),
    "03600390": ShelfItem("София Мел брашно тип 500 1 кг", "flour", 1, "kg"),
    "03901720": ShelfItem("Veda оцет винен 6% 700 мл", "vinegar", 0.7, "l"),
    "09700011": ShelfItem("Банани кг", "bananas", 1, "kg", True),
    "09702481": ShelfItem("Моркови кг", "carrots", 1, "kg", True),
    "20674239": ShelfItem("ББП Лютеница Първомайски оркестър 710 г", "lutenitsa", 0.71, "kg"),
}
SCOPED = {"kzp:" + code: item for code, item in SHELF.items()}
HELD = {
    "00011589": "bread type",
    "00039341": "oil type",
    "00106724": "variable cheese weight",
    "01000190": "5 kg bag and per-kg reference",
    "01003883": "olive grade and bulk weight",
    "20716856": "olive grade and bulk weight",
}
