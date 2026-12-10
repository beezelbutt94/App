/** What a household can choose for its menus, and the validation every save goes through. Shared by the form and the API. */

export const diets = {
  omnivore: "Всичко (всеядно)",
  pescatarian: "Без месо, с риба",
  vegetarian: "Вегетарианско",
  vegan: "Веганско",
  keto: "Кето",
  low_carb: "Нисковъглехидратно",
  high_protein: "Високопротеиново",
  halal: "Халал",
  gluten_free: "Без глутен",
};

/** What the household wants from the menu. The backend sizes portions and weighs money by it. */
export const goals = {
  balanced: { label: "Организирай ми седмицата", hint: "Балансирано меню според домакинството и бюджета." },
  lose_weight: { label: "Отслабване", hint: "По-леки порции за възрастните (около 1800 kcal на ден). Децата не се ограничават." },
  gain_weight: { label: "Покачване на тегло", hint: "По-големи порции за възрастните (около 2600 kcal на ден)." },
  save_money: { label: "По-ниска сметка", hint: "Предпочитаме по-евтините ястия и продуктите в промоция." },
} as const;

export const styles = {
  balanced: { label: "Балансирано", hint: "Разнообразие от месо, риба, бобови, зеленчуци и зърнени." },
  low_sugar: { label: "С малко захар", hint: "Без добавена захар и мед в рецептите." },
  high_vitamin: { label: "Повече витамини", hint: "Повече зеленчуци и плодове всеки ден." },
} as const;

/**
 * The checklist shown for children of three and older: what a child does not eat is kept out of the family dishes.
 * Each entry maps to catalogue ingredient ids. Seasonings and basics (onion, oil, flour, rice) are not on the list:
 * leaving them out would remove most recipes.
 */
export const CHILD_FOODS: { key: string; label: string; ids: string[] }[] = [
  { key: "fish", label: "Риба", ids: ["hake", "mackerel", "salmon", "tuna_canned"] },
  { key: "pork", label: "Свинско", ids: ["pork_neck", "pork_shoulder", "pork_mince"] },
  { key: "beef", label: "Телешко", ids: ["beef_stew", "beef_mince"] },
  { key: "beans", label: "Боб", ids: ["dry_beans"] },
  { key: "lentils", label: "Леща", ids: ["lentils"] },
  { key: "chickpeas", label: "Нахут", ids: ["chickpeas"] },
  { key: "spinach", label: "Спанак", ids: ["spinach", "frozen_spinach"] },
  { key: "cabbage", label: "Зеле", ids: ["cabbage"] },
  { key: "zucchini", label: "Тиквички", ids: ["zucchini"] },
  { key: "pumpkin", label: "Тиква", ids: ["pumpkin"] },
  { key: "peppers", label: "Чушки", ids: ["peppers"] },
  { key: "tomatoes", label: "Пресни домати", ids: ["tomatoes"] },
  { key: "cucumbers", label: "Краставици", ids: ["cucumbers"] },
  { key: "mushrooms", label: "Гъби", ids: ["mushrooms"] },
  { key: "leeks", label: "Праз", ids: ["leeks"] },
  { key: "peas", label: "Грах", ids: ["frozen_peas"] },
  { key: "yogurt", label: "Кисело мляко", ids: ["yogurt"] },
  { key: "white_cheese", label: "Сирене", ids: ["white_cheese"] },
  { key: "cottage_cheese", label: "Извара", ids: ["cottage_cheese"] },
  { key: "oats", label: "Овесени ядки", ids: ["oats"] },
  { key: "bulgur", label: "Булгур", ids: ["bulgur"] },
];
const CHILD_FOOD_IDS = new Set(CHILD_FOODS.flatMap((f) => f.ids));

export type ChildStage = "milk_only" | "baby" | "toddler" | "child";

/** How a child eats, from its age; mirrors backend/src/domain/household.ts. Unknown months under one year: milk only. */
export function childStage(ageYears: number, months?: number | null): ChildStage {
  if (ageYears >= 3) return "child";
  if (ageYears >= 1) return "toddler";
  return typeof months === "number" && Number.isFinite(months) && months >= 6 ? "baby" : "milk_only";
}

export const stageHints: Record<ChildStage, string> = {
  milk_only: "Под 6 месеца: само кърма или адаптирано мляко. Не планираме и не купуваме храна за това дете.",
  baby: "6–11 месеца: отделно бебешко меню с пюрета, без сол, захар и мед.",
  toddler: "1–2 години: отделно меню за малки деца с меки ястия на малки парчета.",
  child: "3+ години: семейните ястия в детска порция.",
};

/** A Google Maps link that opens directions to a store, by coordinates when known, else by its name and address. */
export function directionsUrl(store: { name: string; city?: string | null; address?: string | null; lat?: number | null; lng?: number | null }): string {
  const hasPoint = typeof store.lat === "number" && typeof store.lng === "number" && Number.isFinite(store.lat) && Number.isFinite(store.lng);
  const destination = hasPoint ? `${store.lat},${store.lng}` : [store.name, store.address, store.city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export function needsOnboarding(p: { preferred_store_ids?: unknown } | null): boolean {
  return !p || !Array.isArray(p.preferred_store_ids) || p.preferred_store_ids.length === 0;
}

export interface ValidPreferences {
  diet: string; budget_eur: number; timeframe_days: number; household_adults: number; household_children: number;
  children_ages: number[]; allergies: string[]; preferred_store_ids: string[]; excluded_ingredients: string[]; preferred_ingredients?: string[]; meals_per_day: number;
  menu_goal: keyof typeof goals; menu_style: keyof typeof styles; allow_tofu: boolean; children_months: number[]; child_dislikes: string[];
}

/** The columns added by the menu personalisation migration; a database without them is saved without them. */
export const PERSONALISATION_COLUMNS = ["menu_goal", "menu_style", "allow_tofu", "children_months", "child_dislikes"] as const;

export function validatePreferences(raw: unknown, allergenCodes: string[]): ValidPreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("Невалидни настройки.");
  const p = raw as Record<string, unknown>;
  const number = (key: string, min: number, max: number, integer = true) => {
    const v = p[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) throw Error("Провери бюджета, периода и броя хора.");
    return v;
  };
  const strings = (key: string, max: number) => {
    const v = p[key];
    if (!Array.isArray(v) || v.length > max || v.some((x) => typeof x !== "string" || x.length > 80)) throw Error("Невалиден избор.");
    return [...new Set(v)] as string[];
  };
  const diet = p.diet;
  if (typeof diet !== "string" || !Object.hasOwn(diets, diet)) throw Error("Избери хранителен режим.");
  const allergies = strings("allergies", 14);
  if (allergies.some((x) => !allergenCodes.includes(x))) throw Error("Непознат алерген.");
  if (allergies.length && p.health_consent !== true) throw Error("Необходимо е съгласие за запазване на алергиите.");
  const stores = strings("preferred_store_ids", 3);
  if (!stores.length || stores.some((x) => !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x))) throw Error("Избери от един до три магазина.");
  const children = number("household_children", 0, 12);
  const ages = p.children_ages;
  if (!Array.isArray(ages) || ages.length !== children || ages.some((x) => typeof x !== "number" || !Number.isInteger(x) || x < 0 || x > 17)) throw Error("Посочи възрастта на всяко дете.");

  // Older clients send none of the fields below: they keep the defaults.
  const goal = p.menu_goal ?? "balanced";
  if (typeof goal !== "string" || !Object.hasOwn(goals, goal)) throw Error("Избери цел на менюто.");
  const style = p.menu_style ?? "balanced";
  if (typeof style !== "string" || !Object.hasOwn(styles, style)) throw Error("Избери вид меню.");
  if (p.allow_tofu !== undefined && typeof p.allow_tofu !== "boolean") throw Error("Невалиден избор за тофу.");
  const rawMonths = p.children_months ?? (ages as number[]).map(() => 0);
  if (!Array.isArray(rawMonths) || rawMonths.length !== children || rawMonths.some((x) => typeof x !== "number" || !Number.isInteger(x) || x < 0 || x > 11)) {
    throw Error("Посочи месеците на всяко дете под 1 година.");
  }
  // Months only matter under one year; older children are stored as whole years.
  const months = (ages as number[]).map((age, i) => (age === 0 ? (rawMonths[i] as number) : 0));
  // A baby with no months given must not be guessed into a baby menu: the form requires them.
  if ((ages as number[]).some((age) => age === 0) && p.children_months === undefined) throw Error("Посочи месеците на всяко дете под 1 година.");
  const stages = (ages as number[]).map((age, i) => childStage(age, months[i]));
  if (stages.some((s) => s === "baby" || s === "toddler") && p.child_menu_notice !== true) {
    throw Error("Потвърди, че си прочел бележката за менюто на най-малките.");
  }
  const dislikes = p.child_dislikes === undefined ? [] : strings("child_dislikes", 80);
  if (dislikes.some((id) => !CHILD_FOOD_IDS.has(id))) throw Error("Невалиден избор в детския списък.");

  return {
    diet, budget_eur: number("budget_eur", 1, 10000, false), timeframe_days: number("timeframe_days", 1, 31),
    household_adults: number("household_adults", 1, 12), household_children: children, children_ages: ages as number[], allergies,
    preferred_store_ids: stores, excluded_ingredients: strings("excluded_ingredients", 50).map((x) => x.trim()).filter(Boolean),
    ...(p.preferred_ingredients === undefined ? {} : { preferred_ingredients: strings("preferred_ingredients", 150) }),
    meals_per_day: number("meals_per_day", 1, 5),
    menu_goal: goal as keyof typeof goals, menu_style: style as keyof typeof styles, allow_tofu: p.allow_tofu === true,
    children_months: months,
    // The checklist is for children who share the family dishes; without one, nothing is excluded on their behalf.
    child_dislikes: stages.includes("child") ? dislikes : [],
  };
}
