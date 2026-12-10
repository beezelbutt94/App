/** General meal-planning references, not individual medical prescriptions. See docs/PLANNER_QUALITY.md. */
import { toBaseQuantity } from "./grocery.js";
import { adultCalorieTarget } from "./household.js";
import { macroTotalsPerPortion } from "./nutrition.js";
import type { Diet, Ingredient, PlanDraft, Preferences, Recipe } from "./types.js";

export const PRODUCE = new Set(["carrots", "cabbage", "tomatoes", "canned_tomatoes", "tomato_passata", "peppers",
  "spinach", "frozen_spinach", "frozen_peas", "frozen_mixed_veg", "zucchini", "pumpkin", "cucumbers",
  "lettuce", "mushrooms", "leeks", "apples", "bananas", "oranges"]);
export const WHOLEGRAINS = new Set(["bread_wholegrain", "oats", "bulgur"]);
export const PULSES = new Set(["dry_beans", "lentils", "chickpeas", "tofu"]);
export const ADULT_PRODUCE_GOAL_G = 400;

/**
 * A practical basket sanity ceiling, not a medical dietary prescription.
 * A one-day plan may still include a three-egg dish, but weeks cannot accumulate
 * dozens of eggs per person simply because the same cheap dishes repeat.
 */
export const MAX_EGGS_PER_WEEK_HARD = 14;
export function maxEggsForDays(days: number): number {
  return Math.max(3, Math.ceil(MAX_EGGS_PER_WEEK_HARD * Math.max(1, days) / 7));
}

/** Count both the shared recipe and optional diet-group sides, in adult-portion equivalents. */
export function recipeEggsPerPortion(recipe: Pick<Recipe, "ingredients" | "addOns">, householdPortions: number): number {
  const count = (items: Recipe["ingredients"]) =>
    items.reduce((sum, item) => sum + (item.ingredientId === "eggs" && item.unit === "pc" ? item.quantityPerPortion : 0), 0);
  if (!Number.isFinite(householdPortions) || householdPortions <= 0) return Number.NaN;
  return count(recipe.ingredients) + (recipe.addOns ?? []).reduce((sum, side) =>
    sum + count(side.ingredients) * side.portions / householdPortions, 0);
}

/** Reject clearly excessive egg shopping before ANY generated plan can be persisted. */
export function eggQuantityProblems(plan: PlanDraft, householdPortions: number): string[] {
  if (!Number.isFinite(householdPortions) || householdPortions <= 0)
    return ["Invalid household serving count for grocery quantities."];
  const byId = new Map(plan.recipes.map((recipe) => [recipe.id, recipe]));
  let eggs = 0;
  for (const day of plan.days) for (const meal of day.meals) {
    const recipe = byId.get(meal.recipeId);
    if (recipe) eggs += recipeEggsPerPortion(recipe, householdPortions);
  }
  const limit = maxEggsForDays(plan.days.length);
  if (!Number.isFinite(eggs))
    return ["Invalid egg quantities in the meal plan."];
  return eggs > limit + 0.01
    ? [`Menu uses ${Math.round(eggs * householdPortions)} eggs for ${plan.days.length} days (${eggs.toFixed(1)} per adult portion); practical grocery limit is ${limit} per adult portion. Replace repeated egg-based dishes.`]
    : [];
}

export function recipeProfile(recipe: Pick<Recipe, "ingredients">, ingredients: Map<string, Ingredient>) {
  const completeEnergy = recipe.ingredients.length > 0 && recipe.ingredients.every((x) => {
    const value = ingredients.get(x.ingredientId)?.kcalPerUnit;
    return value !== null && value !== undefined && Number.isFinite(value) && value >= 0;
  });
  const sum = (ids: Set<string>) => recipe.ingredients.reduce((n, x) =>
    n + (ids.has(x.ingredientId) && x.unit === "g" ? x.quantityPerPortion : 0), 0);
  return {
    kcal: completeEnergy ? recipe.ingredients.reduce((n, x) => n + toBaseQuantity(x.quantityPerPortion, x.unit) *
      ingredients.get(x.ingredientId)!.kcalPerUnit!, 0) : null,
    macros: macroTotalsPerPortion(recipe, ingredients),
    produceG: sum(PRODUCE), wholegrainG: sum(WHOLEGRAINS), pulsesG: sum(PULSES),
    eggs: recipe.ingredients.reduce((n, x) => n + (x.ingredientId === "eggs" ? x.quantityPerPortion : 0), 0),
  };
}

/** Model calorie labels never override known ingredient quantities and catalogue energy values. */
export function recalculatePlanCalories(plan: PlanDraft, ingredients: Map<string, Ingredient>): PlanDraft {
  return { ...plan, recipes: plan.recipes.map((r) => {
    const { kcal } = recipeProfile(r, ingredients);
    return kcal === null ? r : { ...r, kcalPerPortion: Math.round(kcal) };
  }) };
}

export function hasCompleteNutrition(plan: PlanDraft, ingredients: Map<string, Ingredient>): boolean {
  return plan.recipes.every((r) => [r, ...(r.addOns ?? [])].every((part) => {
    const profile = recipeProfile(part, ingredients);
    return profile.kcal !== null && profile.macros !== null;
  }));
}

/** Standard adult fat bounds would contradict explicitly selected keto/low-carb diets. */
export function adultFatCeiling(prefs: Pick<Preferences, "diet">): number | null {
  return prefs.diet === "keto" || prefs.diet === "low_carb" ? null : 0.35;
}

/** Conservative TOTAL-carbohydrate planning caps. Not net carbs, GI measurement or medical treatment. */
export function adultCarbCeiling(prefs: Pick<Preferences, "diet">): number | null {
  return prefs.diet === "keto" ? 50 : prefs.diet === "low_carb" ? 130 : null;
}

function adultDiets(prefs: Preferences): Diet[] {
  const other = (prefs.dietGroups ?? []).filter((g) => g.diet !== prefs.diet);
  const diets = other.filter((g) => g.adults > 0).map((g) => g.diet);
  if (prefs.adults > other.reduce((n, g) => n + g.adults, 0)) diets.push(prefs.diet);
  return [...new Set(diets)];
}

/** Broad rejection thresholds catch grossly unbalanced AI output; library optimisation has tighter soft goals. */
export function nutritionFeedback(plan: PlanDraft, prefs: Preferences, ingredients: Map<string, Ingredient>, hardOnly = false): string[] {
  // One/two selected meals are not evidence about someone's entire daily diet.
  if (prefs.mealsPerDay < 3) return [];
  const feedback: string[] = [];
  const byId = new Map(plan.recipes.map((r) => [r.id, r]));
  for (const diet of adultDiets(prefs)) for (const day of plan.days) {
    const profiles = day.meals.map((m) => {
      const r = byId.get(m.recipeId)!;
      return recipeProfile({ ingredients: [...r.ingredients,
        ...(r.addOns ?? []).filter((a) => a.diet === diet).flatMap((a) => a.ingredients)] }, ingredients);
    });
    const knownEnergy = profiles.every((p) => p.kcal !== null);
    const knownMacros = profiles.every((p) => p.macros !== null);
    const kcal = profiles.reduce((n, p) => n + (p.kcal ?? 0), 0);
    const protein = profiles.reduce((n, p) => n + (p.macros?.protein_g ?? 0), 0);
    const fat = profiles.reduce((n, p) => n + (p.macros?.fat_g ?? 0), 0);
    const carbs = profiles.reduce((n, p) => n + (p.macros?.carbs_g ?? 0), 0);
    const carbLimit = adultCarbCeiling({diet});
    const target = adultCalorieTarget(prefs);
    if (knownEnergy && (kcal < target * 0.75 || kcal > target * 1.25))
      feedback.push(`Day ${day.day + 1} (${diet} adult portion) has ${Math.round(kcal)} ingredient-derived kcal; aim near ${target}, not smaller portions to fake a cheaper complete day.`);
    if (carbLimit !== null && (!knownMacros || carbs > carbLimit + 0.01))
      feedback.push(knownMacros
        ? `Day ${day.day + 1} (${diet} adult portion) has ${Math.round(carbs)} g total carbohydrate, above the ${carbLimit} g planning cap. Swap to permitted lower-carbohydrate foods; never waive allergies or energy coverage.`
        : `Day ${day.day + 1} (${diet}) has unknown nutrient data; the strict carbohydrate limit cannot be verified.`);
    if (hardOnly) continue;
    if (knownEnergy && knownMacros && kcal > 0 && protein * 4 / kcal < 0.1)
      feedback.push(`Day ${day.day + 1} (${diet}) has too little protein relative to energy. Add permitted legumes, fish, lean meat, eggs or dairy.`);
    if (knownEnergy && knownMacros && kcal > 0 && adultFatCeiling({ diet }) !== null && fat * 9 / kcal > 0.45)
      feedback.push(`Day ${day.day + 1} (${diet}) is dominated by fat. Reduce frying oil and fatty ingredients; use a varied adult meal pattern.`);
    if (profiles.reduce((n, p) => n + p.produceG, 0) < 200)
      feedback.push(`Day ${day.day + 1} (${diet}) needs substantial fruit and vegetables; aim for 400 g per adult across the day. Potatoes and refined starch do not count.`);
  }
  return feedback;
}

export function nutritionShortfallNote(prefs: Preferences): string {
  return prefs.locale === "bg"
    ? "Част от общите хранителни цели за възрастни не са постигнати с този бюджет, магазини и ограничения. Менюто не е потвърдено като пълноценен индивидуален хранителен режим."
    : "Some general adult nutrition goals could not be met with this budget, stores and restrictions. This menu is not verified as a complete individual diet.";
}

export function planningAdvice(prefs: Preferences, estimatedPrices = false): string[] {
  const bg = prefs.locale === "bg";
  const notes = [bg
    ? "Хранителните стойности са приблизителни по съставките. Фибри, сол, витамини и минерали не са напълно отчетени; менюто не е индивидуален медицински режим."
    : "Nutrition is estimated from ingredients. Fibre, salt, vitamins and minerals are not fully tracked; this is not an individual medical diet.",
  bg ? "Бюджетът включва цели опаковки. Оставете резерв за промени в цените; остатъците вече са платени и не намаляват сумата на касата. Продуктите от килера се приемат за налични."
    : "The budget includes whole packs. Leave room for price changes; leftover contents are already paid for and do not reduce checkout spend. Pantry items are assumed to be available."];
  const kcal = Math.round(adultCalorieTarget(prefs));
  if (prefs.menuGoal === "lose_weight") notes.push(bg
    ? `Целта е отслабване: порциите за възрастни са оразмерени за около ${kcal} kcal на ден. Това е общ ориентир, не медицинска препоръка; при заболяване, бременност или кърмене се консултирайте с лекар.`
    : `Goal: weight loss. Adult portions are sized for about ${kcal} kcal a day. This is a general reference, not medical advice; with a medical condition, pregnancy or breastfeeding, ask your doctor.`);
  if (prefs.menuGoal === "gain_weight") notes.push(bg
    ? `Целта е покачване на тегло: порциите за възрастни са оразмерени за около ${kcal} kcal на ден. Това е общ ориентир, не медицинска препоръка.`
    : `Goal: weight gain. Adult portions are sized for about ${kcal} kcal a day. This is a general reference, not medical advice.`);
  if (prefs.menuGoal === "save_money") notes.push(bg
    ? "Целта е по-ниска сметка: менюто предпочита по-евтините ястия и продуктите в промоция и не харчи остатъка от бюджета за по-скъпи продукти."
    : "Goal: a lower grocery bill. The menu prefers cheaper dishes and promoted products and does not spend the rest of the budget on dearer products.");
  if (prefs.menuStyle === "low_sugar") notes.push(bg
    ? "Меню с малко захар: без добавена захар и мед в рецептите. Плодовете и млечните продукти съдържат естествени захари."
    : "Low-sugar menu: no added sugar or honey in the recipes. Fruit and dairy contain natural sugars.");
  if (prefs.menuStyle === "high_vitamin") notes.push(bg
    ? "Меню с повече витамини: търсим повече зеленчуци и плодове всеки ден. Витамините не се измерват по рецепта; това е акцент върху пресните продукти."
    : "High-vitamin menu: more vegetables and fruit every day. Vitamins are not measured per recipe; this is an emphasis on fresh produce.");
  if (prefs.mealsPerDay < 3) notes.push(bg
    ? "Избраните хранения са частичен план; не оценяват пълния дневен хранителен прием."
    : "These selected meals form a partial plan; they do not establish complete daily nutrition.");
  if (prefs.children > 0) notes.push(bg
    ? "Детските порции са ориентировъчни и не следват калорийното ограничение на възрастните. За малките деца отделете порция преди солта и подсладителите, сготвяйте добре яйцата/месото/рибата, махайте костите и нарязвайте/омекотявайте храната. Децата имат различни нужди от мазнини и протеин."
    : "Child portions are approximate and do not follow adults' calorie restriction. For young children set aside food before salt/sweeteners, cook eggs/meat/fish thoroughly, remove bones and chop/soften food. Children have different fat and protein needs.");
  if (estimatedPrices) notes.push(bg
    ? "Част от цените са ориентировъчни. След края на офертата бъдещите покупки ползват последната редовна цена без отстъпка. Проверете наличностите и цените преди пазаруване."
    : "Some prices are estimates. After a quote expires, future trips use its last regular price without the discount. Confirm availability and shelf prices before shopping.");
  return notes;
}

/** The same dish must not recur under another meal slot, ID or spelling. */
export function dishName(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function menuVarietyProblems(plan: Pick<PlanDraft, "days" | "recipes">): string[] {
  const recipes = new Map(plan.recipes.map(r => [r.id, r]));
  const ids = new Set<string>();
  const methods = new Set<string>();
  const names = new Set<string>();
  const problems: string[] = [];
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      const id = (recipe?.culinarySourceId ?? meal.recipeId).replace(/^(breakfast|lunch|dinner|snack):/, "");
      const name = recipe && dishName(recipe.name);
      // A model can rename a clone. Compare its method and ingredients independently of serving size.
      const method = recipe && JSON.stringify([
        recipe.ingredients.map(i => i.ingredientId).sort(), dishName(recipe.steps.join(" ")),
      ]);
      if (ids.has(id) || (name && names.has(name)) || (method && methods.has(method))) {
        problems.push(`Dish ${id} repeats on day ${day.day + 1}. Choose a different dish.`);
      }
      if (method) methods.add(method);
      ids.add(id);
      if (name) names.add(name);
    }
  }
  return problems;
}

/** The only opt-out is a personal recipe explicitly chosen by the owner in a swap.
 * Never infer this permission from an AI-generated ID. */
export function menuPolicyProblems(plan: PlanDraft, personalIds?: ReadonlySet<string>): string[] {
  return [...menuVarietyProblems(plan), ...plan.recipes
    .filter(r => r.cuisine !== "bulgarian" && !personalIds?.has(r.id))
    .map(r => `Dish ${r.id} must use Bulgarian cuisine.`)];
}
