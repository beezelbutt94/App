/**
 * Turns the ingredient lines of a recipe book entry into catalogue ingredients the planner can price and check.
 * Deterministic and strict on purpose: a line is either understood exactly (ingredient + amount in the catalogue's
 * unit) or reported as not understood. A recipe with any line not understood is kept in the book but never offered as
 * a menu swap, so a guess can never put an allergen or a wrong amount on the table.
 */
export type BaseUnit = "kg" | "l" | "pc";
export interface CatalogItem { id: string; name_bg: string; name_en: string; base_unit: BaseUnit; aliases: string[] }
export interface MappedIngredient { ingredient_id: string; quantity: number; unit: "g" | "ml" | "pc" }
export type ParsedLine =
  | { raw: string; status: "mapped"; item: MappedIngredient; name: string }
  | { raw: string; status: "skipped"; name: string }
  | { raw: string; status: "unmapped"; reason: string };

/** Lines used "to taste" or from the tap: no amount needed, nothing bought for them. */
const SKIPPABLE: [RegExp, string][] = [
  [/(?<!\p{L})(сол|salt)(?!\p{L})/u, "сол"],
  [/(?<!\p{L})(вода|water)(?!\p{L})/u, "вода"],
  [/(?<!\p{L})(черен пипер|black pepper)(?!\p{L})/u, "черен пипер"],
  [/(?<!\p{L})(подправки|spices)(?!\p{L})/u, "подправки"],
];
const UNIT_WORDS: [RegExp, "g" | "kg" | "ml" | "l" | "pc"][] = [
  [/^(?:кг|kg|килограма?)\.?$/u, "kg"],
  [/^(?:г|гр|g|gr|грама?)\.?$/u, "g"],
  [/^(?:л|l|литра?)\.?$/u, "l"],
  [/^(?:мл|ml|милилитра?)\.?$/u, "ml"],
  [/^(?:бр|броя?|pcs?|pieces?|шт)\.?$/u, "pc"],
];
const MAX_PER_RECIPE = { g: 10000, ml: 10000, pc: 60 } as const;

function normal(text: string): string {
  return text.toLowerCase().replace(/ё/g, "е").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
}

/** Names that identify each catalogue item, longest first, so "пилешко филе" wins over "пиле". */
function matchers(catalog: CatalogItem[]): { word: string; item: CatalogItem }[] {
  const out: { word: string; item: CatalogItem }[] = [];
  for (const item of catalog) for (const w of [item.name_bg, item.name_en, ...item.aliases]) {
    const word = normal(w);
    if (word.length >= 3) out.push({ word, item });
  }
  return out.sort((a, b) => b.word.length - a.word.length);
}

const wordAt = (text: string, word: string) =>
  new RegExp(`(?<!\\p{L})${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(text);

/** The amount at the start of a line: "500 г", "1,5 кг", "2 бр.", "3" (pieces), "½ кг". */
function amountOf(text: string): { quantity: number; unit: "g" | "kg" | "ml" | "l" | "pc" | null; rest: string } | null {
  const m = /^(\d+(?:[.,]\d+)?|\d+\/\d+|½|¼|¾)\s*([\p{L}.]+)?\s*(.*)$/u.exec(text);
  if (!m) return null;
  const raw = m[1]!;
  const quantity = raw === "½" ? 0.5 : raw === "¼" ? 0.25 : raw === "¾" ? 0.75
    : raw.includes("/") ? Number(raw.split("/")[0]) / Number(raw.split("/")[1]) : Number(raw.replace(",", "."));
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const unitWord = m[2] ?? "";
  const unit = UNIT_WORDS.find(([re]) => re.test(unitWord))?.[1] ?? null;
  return { quantity, unit, rest: unit ? m[3]! : `${unitWord} ${m[3]}`.trim() };
}

export function parseIngredientLine(raw: string, catalog: CatalogItem[], prepared = matchers(catalog)): ParsedLine {
  const text = normal(raw.replace(/^(?:[-*•]\s*|\d+[.)]\s+(?=\D))/u, ""));
  if (!text) return { raw, status: "unmapped", reason: "празен ред" };
  const amount = amountOf(text);
  const name = amount ? amount.rest : text;
  const hit = prepared.find((m) => wordAt(name, m.word));
  if (!amount) {
    const skip = SKIPPABLE.find(([re]) => re.test(text));
    if (skip && !hit) return { raw, status: "skipped", name: skip[1] };
    if (skip && hit && ["salt", "black_pepper"].includes(hit.item.id)) return { raw, status: "skipped", name: skip[1] };
    return { raw, status: "unmapped", reason: "липсва количество (напр. 200 г)" };
  }
  if (!hit) {
    if (SKIPPABLE.some(([re]) => re.test(name))) return { raw, status: "skipped", name: name };
    return { raw, status: "unmapped", reason: "продуктът не е в каталога" };
  }
  const base = hit.item.base_unit;
  const unit = amount.unit ?? "pc";
  let quantity: number | null = null;
  let recipeUnit: "g" | "ml" | "pc" = base === "kg" ? "g" : base === "l" ? "ml" : "pc";
  if (base === "kg" && (unit === "g" || unit === "kg")) quantity = unit === "kg" ? amount.quantity * 1000 : amount.quantity;
  if (base === "l" && (unit === "ml" || unit === "l")) quantity = unit === "l" ? amount.quantity * 1000 : amount.quantity;
  if (base === "pc" && unit === "pc") { quantity = amount.quantity; recipeUnit = "pc"; }
  if (quantity === null) {
    const want = base === "kg" ? "грамове" : base === "l" ? "милилитри" : "брой";
    return { raw, status: "unmapped", reason: `за ${normal(hit.item.name_bg)} въведи количество в ${want}` };
  }
  quantity = Math.round(quantity * 100) / 100;
  if (quantity <= 0 || quantity > MAX_PER_RECIPE[recipeUnit]) return { raw, status: "unmapped", reason: "нереалистично количество" };
  return { raw, status: "mapped", name: hit.item.name_bg, item: { ingredient_id: hit.item.id, quantity, unit: recipeUnit } };
}

export interface ParsedRecipe { lines: ParsedLine[]; ingredients: MappedIngredient[] | null }

/**
 * All lines of an entry. `ingredients` is the planner-ready list (same ingredient on two lines is added up) or null
 * when any line is not understood or nothing was mapped.
 */
export function parseIngredients(text: string, catalog: CatalogItem[]): ParsedRecipe {
  const prepared = matchers(catalog);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 60).map((l) => parseIngredientLine(l, catalog, prepared));
  if (!lines.length || lines.some((l) => l.status === "unmapped")) return { lines, ingredients: null };
  const sum = new Map<string, MappedIngredient>();
  for (const l of lines) if (l.status === "mapped") {
    const had = sum.get(l.item.ingredient_id);
    sum.set(l.item.ingredient_id, { ...l.item, quantity: Math.round(((had?.quantity ?? 0) + l.item.quantity) * 100) / 100 });
  }
  return { lines, ingredients: sum.size ? [...sum.values()] : null };
}
