import type { ChildStage, Diet, MenuGoal, Preferences } from "./types.js";

export const DEFAULT_ADULT_KCAL = 2200;

/**
 * Daily energy an adult's menu is sized to for each goal, when the household set no number of its own. These are
 * general planning references (a moderate deficit or surplus around the default), not individual prescriptions.
 */
export const GOAL_ADULT_KCAL: Record<MenuGoal, number> = {
  balanced: DEFAULT_ADULT_KCAL, lose_weight: 1800, gain_weight: 2600,
};

/** A planning reference or an explicit adult preference, never a model-generated prescription. */
export function adultCalorieTarget(p: Pick<Preferences, "calorieTargetPerAdult"> & Partial<Pick<Preferences, "menuGoal">>): number {
  const value = p.calorieTargetPerAdult;
  if (value !== null && Number.isFinite(value) && value > 0) return value;
  return GOAL_ADULT_KCAL[p.menuGoal ?? "balanced"] ?? DEFAULT_ADULT_KCAL;
}

/**
 * How a child eats, from its age. Under one year the months decide; when they are unknown the child is treated as
 * under six months, so nothing is planned for it rather than solid food guessed.
 */
export function childStage(ageYears: number, months?: number | null): ChildStage {
  if (ageYears >= 3) return "child";
  if (ageYears >= 1) return "toddler";
  return typeof months === "number" && Number.isFinite(months) && months >= 6 ? "baby" : "milk_only";
}

export interface ChildInfo { ageYears: number; months: number; stage: ChildStage; ageInMonths: number }

/** Every child with a known age, with its stage. */
export function childProfiles(p: Pick<Preferences, "children" | "childrenAges"> & Partial<Pick<Preferences, "childrenMonths">>): ChildInfo[] {
  return p.childrenAges.slice(0, p.children).map((ageYears, i) => {
    const raw = p.childrenMonths?.[i];
    const known = typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 11;
    const months = known ? Math.floor(raw) : 0;
    return { ageYears, months, stage: childStage(ageYears, known ? months : null), ageInMonths: ageYears * 12 + months };
  });
}

/**
 * Approximate age-based serving references of the FAMILY dishes, not individual paediatric energy prescriptions.
 * Children under three do not eat the family dishes (see childStage): they count as no portion here.
 */
export function childPortion(age: number): number {
  if (age < 3) return 0;
  if (age < 4) return 0.4;
  if (age < 9) return 0.6;
  if (age < 14) return 0.8;
  return 1;
}

/** Household size in adult-portion equivalents: 2 adults + a 6-year-old = 2.6 portions. */
export function householdPortions(p: Pick<Preferences, "adults" | "children" | "childrenAges"> &
  Partial<Pick<Preferences, "calorieTargetPerAdult" | "menuGoal">>): number {
  const known = p.childrenAges.slice(0, p.children).map(childPortion);
  const unknown = Math.max(0, p.children - known.length) * 0.6;
  // Changing adults' calorie preference must not put children on the adults' calorie restriction.
  // These remain approximate reference portions, not individual paediatric calorie prescriptions.
  const adultKcal = adultCalorieTarget({ calorieTargetPerAdult: p.calorieTargetPerAdult ?? null, menuGoal: p.menuGoal });
  const total = p.adults + (known.reduce((a, b) => a + b, 0) + unknown) * DEFAULT_ADULT_KCAL / adultKcal;
  return Math.round(total * 10000) / 10000;
}

/**
 * The factor a menu's amounts are written with: the household's portions to two decimals, which is what the menu row
 * keeps (menus.household_portions). A swap reads it back from there, so the list must be written with this very
 * number; with the finer one, a swap's arithmetic would differ from the list by a few grams on every line.
 */
export function menuPortions(p: Parameters<typeof householdPortions>[0]): number {
  return Math.round(householdPortions(p) * 100) / 100;
}

export function householdKcalPerDay(p: Preferences): number {
  return householdPortions(p) * adultCalorieTarget(p);
}

export function youngestChildAge(p: Pick<Preferences, "children" | "childrenAges">): number | null {
  if (p.children === 0) return null;
  const ages = p.childrenAges.slice(0, p.children);
  return ages.length ? Math.min(...ages) : null;
}

/**
 * Who eats which diet, in adult-portion equivalents: each group with a different diet, and the household's
 * main diet for everyone else. Groups are part of the household, so their portions come out of the total.
 */
export function dietPortions(p: Preferences): { diet: Diet; portions: number }[] {
  const byDiet = new Map<Diet, number>();
  for (const g of p.dietGroups ?? []) {
    if (g.diet === p.diet || g.adults + g.children <= 0) continue;
    const portions = householdPortions({ adults: g.adults, children: g.children, childrenAges: g.childrenAges ?? [],
      calorieTargetPerAdult: p.calorieTargetPerAdult, menuGoal: p.menuGoal });
    byDiet.set(g.diet, (byDiet.get(g.diet) ?? 0) + portions);
  }
  const total = householdPortions(p);
  const groups = [...byDiet].map(([diet, portions]) => ({ diet, portions: Math.round(portions * 10000) / 10000 }));
  const main = Math.round(Math.max(0, total - groups.reduce((s, g) => s + g.portions, 0)) * 10000) / 10000;
  return [{ diet: p.diet, portions: main }, ...groups].filter((d) => d.portions > 0);
}

/** Every diet eaten at this table; the shared base of each meal must suit all of them. */
export function householdDiets(p: Preferences): Diet[] {
  const diets = dietPortions(p).map((d) => d.diet);
  return diets.length ? diets : [p.diet];
}
