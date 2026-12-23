/**
 * Households with a declared food allergy, or a gluten-free diet, are not given a menu yet.
 *
 * Recipes are filtered by the allergens of their ingredients (domain/safety.ts), but a dish is cooked from packs
 * bought in a shop, and a pack can carry an allergen or a "may contain traces" warning that its ingredient does not.
 * The service holds no reviewed label data, so it refuses these households instead of handing them a menu it cannot
 * stand behind. Whether and how to serve them is the owner's decision: it is this one switch. Until then the refusal
 * keeps the code the website and the published app already know.
 */
import { effectiveAllergies } from "../domain/safety.js";
import type { Preferences } from "../domain/types.js";
import { HttpError } from "../http.js";

export const SERVES_ALLERGY_HOUSEHOLDS: boolean = false;

export const allergyHoldCode = "unverified_product_labels";

export function allergyHoldMessage(prefs: Pick<Preferences, "locale">): string {
  return prefs.locale === "bg"
    ? "Все още не съставяме менюта за домакинства с посочени алергии или безглутеново хранене: нямаме проверени данни за етикетите и за възможни следи от алергени в продуктите. Запазете ограниченията си. Този отказ не използва меню или смяна."
    : "We do not make menus for households with declared allergies or a gluten-free diet yet: we have no verified data on product labels and possible traces of allergens. Keep your restrictions. This refusal does not use a menu or swap.";
}

/** The household declared an allergy, or eats gluten-free (which counts as one). */
export const hasAllergies = (prefs: Preferences): boolean => effectiveAllergies(prefs).length > 0;

export const allergyHold = (prefs: Pick<Preferences, "locale">) => new HttpError(409, allergyHoldCode, allergyHoldMessage(prefs));

/** Run before a menu is made, changed or saved. A refusal here uses no menu, no swap and no quota. */
export function requireAllergyService(prefs: Preferences): void {
  if (!SERVES_ALLERGY_HOUSEHOLDS && hasAllergies(prefs)) throw allergyHold(prefs);
}
