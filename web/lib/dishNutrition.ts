import ciqual from "../content/nutrition/ciqual-2025.json";
import localLabels from "../content/nutrition/bulgarian-label-references.json";

export const nutrientGroups = [
  { title: "Основни хранителни стойности", rows: [
    ["energy_kcal", "Енергия", "kcal"], ["energy_kj", "Енергия", "kJ"],
    ["fat", "Мазнини", "г"], ["saturates", "Наситени мазнини", "г"],
    ["carbs", "Въглехидрати", "г"], ["sugars", "От които захари", "г"],
    ["fibre", "Влакнини", "г"], ["protein", "Белтъци", "г"], ["salt", "Сол", "г"],
  ] },
  { title: "Витамини", rows: [
    ["vitamin_a", "Витамин A (ретинолов еквивалент)", "µg"], ["beta_carotene", "Бета-каротен", "µg"],
    ["vitamin_c", "Витамин C", "мг"], ["vitamin_d", "Витамин D", "µg"],
    ["vitamin_e", "Витамин E (алфа-токоферол)", "мг"],
    ["vitamin_k1", "Витамин K₁", "µg"], ["vitamin_k2", "Витамин K₂", "µg"],
    ["vitamin_b1", "Витамин B₁", "мг"], ["vitamin_b2", "Витамин B₂", "мг"],
    ["vitamin_b3", "Витамин B₃ (ниацин)", "мг"], ["vitamin_b5", "Витамин B₅", "мг"],
    ["vitamin_b6", "Витамин B₆", "мг"], ["folate", "Витамин B₉ (общо фолати)", "µg"],
    ["vitamin_b12", "Витамин B₁₂", "µg"],
  ] },
  { title: "Минерали", rows: [
    ["calcium", "Калций", "мг"], ["chloride", "Хлорид", "мг"], ["copper", "Мед", "мг"],
    ["iron", "Желязо", "мг"], ["iodine", "Йод", "µg"], ["magnesium", "Магнезий", "мг"],
    ["manganese", "Манган", "мг"], ["phosphorus", "Фосфор", "мг"], ["potassium", "Калий", "мг"],
    ["selenium", "Селен", "µg"], ["sodium", "Натрий", "мг"], ["zinc", "Цинк", "мг"],
  ] },
  { title: "Други хранителни компоненти", rows: [
    ["monounsaturates", "Мононенаситени мазнини", "г"], ["polyunsaturates", "Полиненаситени мазнини", "г"],
    ["ala", "Омега-3 (ALA)", "г"], ["epa", "Омега-3 (EPA)", "г"], ["dha", "Омега-3 (DHA)", "г"],
    ["cholesterol", "Холестерол", "мг"], ["fructose", "Фруктоза", "г"], ["glucose", "Глюкоза", "г"],
    ["lactose", "Лактоза", "г"], ["starch", "Нишесте", "г"], ["polyols", "Полиоли", "г"],
  ] },
] as const;

export type Nutrient = typeof nutrientGroups[number]["rows"][number][0];
type Source = { name: string; url: string };
type RawAmount = number | string | readonly number[];
type Profile = Readonly<Partial<Record<Nutrient, RawAmount>>>;
export type NutrientAmount = {
  low: number;
  high: number;
  upperLimit: boolean;
  trace: boolean;
};
export type DishNutrition = {
  values: Partial<Record<Nutrient, NutrientAmount>>;
  matched: number;
  ingredients: number;
  sources: Source[];
  boneInEstimate: boolean;
};
type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields => v && typeof v === "object" && !Array.isArray(v) ? v as Fields : {};
const ciqualSource = {
  name: "ANSES · Ciqual 2025",
  url: "https://doi.org/10.5281/zenodo.17550133",
};
const usdaWhiteBeans = { name: "USDA FoodData Central · Сух бял боб (175202)",
  url: "https://fdc.nal.usda.gov/food-details/175202/nutrients" };
const faoDensity = { name: "FAO/INFOODS · Плътност на храните", url: "https://www.fao.org/4/ap815e/ap815e.pdf" };
const codexOil = { name: "Codex CXS 210-1999 · Плътност на слънчогледовото масло",
  url: "https://www.fao.org/4/Y2774E/y2774e04.htm" };
const eggWeight = { name: "USDA · Ядливо тегло на яйцето",
  url: "https://www.ars.usda.gov/is/np/NutritiveValueofFoods/NutritiveValueofFoods.pdf#page=28" };
const chickenLegYield = { name: "USDA · Ядлива част при пилешки бутчета с кост",
  url: "https://www.fao.org/uploads/media/USDA_handbook_no8_02.pdf#page=33" };
// These three authored recipes put whole, bone-in legs into the pan or broth. Other recipes may use boneless legs.
const authoredBoneIn = /^(?:lib-chicken-rice|lib-pile-po-selski|lib-chicken-potato-stew)(?:-(?:lunch|dinner))?(?:-s[1-9][0-9]*)?$/;
const byVolume = new Map<string, { factor: number; source?: Source }>([
  ["milk", { factor: 1.03, source: faoDensity }], ["cream", { factor: 1, source: faoDensity }],
  ["sunflower_oil", { factor: 0.92, source: codexOil }], ["olive_oil", { factor: 0.918, source: faoDensity }],
  // A transparent approximation for dilute table vinegar; the recipe does not identify a density or brand.
  ["vinegar", { factor: 1 }],
]);
const local = new Map<string, { name: string; url: string; per100g: Profile }>(Object.entries(localLabels));
const generic = new Map<string, { per100g: Profile }>(Object.entries(ciqual));
const keys = nutrientGroups.flatMap(group => group.rows.map(([id]) => id));

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function readAmount(raw: RawAmount | undefined): NutrientAmount | null {
  if (nonnegative(raw)) return { low: raw, high: raw, upperLimit: false, trace: false };
  if (raw === "trace") return { low: 0, high: 0, upperLimit: false, trace: true };
  if (typeof raw === "string" && /^<\d+(?:\.\d+)?$/.test(raw)) {
    const high = Number(raw.slice(1));
    if (Number.isFinite(high) && high > 0) return { low: 0, high, upperLimit: true, trace: false };
  }
  if (Array.isArray(raw) && raw.length === 2 && nonnegative(raw[0]) && nonnegative(raw[1]) && raw[1] >= raw[0]) {
    return { low: raw[0], high: raw[1], upperLimit: false, trace: false };
  }
  return null;
}

function ingredientProfile(row: unknown, quantityField: "quantity_per_portion" | "quantity", servings: number, boneIn: boolean) {
  const { ingredient_id: id, unit, [quantityField]: qty } = fields(row);
  if (typeof id !== "string" || typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > 100_000) return null;
  const localLabel = local.get(id);
  const profile = (localLabel ?? generic.get(id))?.per100g;
  if (!profile || (id === "chicken_legs" && !boneIn)) return null;
  // Same seed form and nutrient definition: SR Legacy 175202, "Sugars, Total" (2000), g/100 g.
  // Never take USDA total carbohydrate here because it includes fibre, unlike the Ciqual field.
  const supplement = id === "dry_beans" && profile.sugars === undefined;
  const per100g = supplement ? { ...profile, sugars: 2.11 } : profile;
  const conversion = unit === "pc" && id === "eggs" ? { factor: 50, source: eggWeight }
    : unit === "ml" ? byVolume.get(id)
    : unit === "g" && id !== "eggs" && !byVolume.has(id) ? { factor: 1 } : undefined;
  if (!conversion) return null;
  const source = localLabel ? { name: localLabel.name, url: localLabel.url } : ciqualSource;
  const isBoneIn = id === "chicken_legs";
  const factor = qty * conversion.factor / (100 * servings);
  // USDA recorded raw meat-and-skin fractions of 50–75% for drumsticks and 63–81% for thighs.
  return { per100g, lowFactor: factor * (isBoneIn ? 0.50 : 1), highFactor: factor * (isBoneIn ? 0.81 : 1),
    boneIn: isBoneIn, sources: [source, ...(supplement ? [usdaWhiteBeans] : []), ...(conversion.source ? [conversion.source] : []),
      ...(isBoneIn ? [chickenLegYield] : [])] };
}

function calculate(ingredients: unknown, quantityField: "quantity_per_portion" | "quantity", servings: number, boneIn = false): DishNutrition | null {
  if (!Array.isArray(ingredients) || ingredients.length === 0 || ingredients.length > 250 ||
      !Number.isSafeInteger(servings) || servings < 1 || servings > 20) return null;
  const rows = ingredients.flatMap(row => {
    const input = ingredientProfile(row, quantityField, servings, boneIn);
    return input ? [input] : [];
  });
  const result: DishNutrition = { values: {}, matched: rows.length, ingredients: ingredients.length,
    boneInEstimate: rows.some(row => row.boneIn),
    sources: [...new Map(rows.flatMap(row => row.sources).map(source => [source.url, source])).values()] };
  // Do not display a partial ingredient total as the total for the dish, even if its macro data was saved elsewhere.
  if (!rows.length) return null;
  if (rows.length !== ingredients.length) return result;
  for (const key of keys) {
    const total = { low: 0, high: 0, upperLimit: false, trace: false };
    let complete = true;
    for (const { per100g, lowFactor, highFactor } of rows) {
      const amount = readAmount(per100g[key]);
      if (!amount) { complete = false; break; }
      total.low += amount.low * lowFactor;
      total.high += amount.high * highFactor;
      total.upperLimit ||= amount.upperLimit;
      total.trace ||= amount.trace;
    }
    if (complete) result.values[key] = total;
  }
  return result;
}

/** Menu recipes and their add-ons already store quantities per portion, even when the displayed list is for the household. */
export function menuDishNutrition(ingredients: unknown, recipeId?: string): DishNutrition | null {
  return calculate(ingredients, "quantity_per_portion", 1, !!recipeId && authoredBoneIn.test(recipeId));
}

/** Personal Recipe Book quantities describe the entire recipe. Do not assume one portion when the count is absent. */
export function personalDishNutrition(ingredients: unknown, servings: unknown): DishNutrition | null {
  return typeof servings === "number" ? calculate(ingredients, "quantity", servings) : null;
}
