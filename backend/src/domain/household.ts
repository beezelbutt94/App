import type { Preferences } from "./types.js";

export const DEFAULT_ADULT_KCAL = 2200;

/** Portion size relative to one adult, by child age (EFSA reference intakes, rounded). */
export function childPortion(age: number): number {
  if (age < 4) return 0.4;
  if (age < 9) return 0.6;
  if (age < 14) return 0.8;
  return 1;
}

/** Household size in adult-portion equivalents: 2 adults + a 6-year-old = 2.6 portions. */
export function householdPortions(p: Pick<Preferences, "adults" | "children" | "childrenAges">): number {
  const known = p.childrenAges.slice(0, p.children).map(childPortion);
  const unknown = Math.max(0, p.children - known.length) * 0.6;
  const total = p.adults + known.reduce((a, b) => a + b, 0) + unknown;
  return Math.round(total * 100) / 100;
}

export function householdKcalPerDay(p: Preferences): number {
  return householdPortions(p) * (p.calorieTargetPerAdult ?? DEFAULT_ADULT_KCAL);
}

export function youngestChildAge(p: Pick<Preferences, "children" | "childrenAges">): number | null {
  if (p.children === 0) return null;
  const ages = p.childrenAges.slice(0, p.children);
  return ages.length ? Math.min(...ages) : null;
}
