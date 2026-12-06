import { rejectedIdentity } from "../domain/retailIdentity.js";
import { addDays, offerValidOnDate, type GroceryLine, type GroceryResult } from "../domain/grocery.js";
import { householdPortions } from "../domain/household.js";
import { auditSavedGroceryCoverage } from "../domain/groceryCoverageAudit.js";
import { effectiveAllergies } from "../domain/safety.js";
import { packLabelCovers, pendingLabelCode, pendingLabelMessage, REVIEWED_PACK_LABELS, type PackLabel } from "../domain/retailLabels.js";
import type { Ingredient, Offer, PlanDraft, Preferences } from "../domain/types.js";
import { HttpError } from "../http.js";
import type { OfferSet } from "./data.js";

type Inventory = { prefs: Preferences; ingredients: Map<string, Ingredient>; offers: OfferSet; startDate: string };
export const labelHold = (p: Preferences) => new HttpError(409, pendingLabelCode, pendingLabelMessage(p));
export const labelDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
export function labelHorizon(p: Preferences, start: string, today: string) {
  const end = addDays(start, Math.max(0, p.days - 1));
  return end > today ? end : today;
}
export function requireLabelService(prefs: Preferences): void {
  if (effectiveAllergies(prefs).length && !REVIEWED_PACK_LABELS.length) throw labelHold(prefs);
}

/** Run before any budget, library or AI decision. Unknown pantry and optional items cannot be assumed available. */
export function reviewedInventory<T extends Inventory>(inputs: T, today = labelDay(),
  reviews: readonly PackLabel[] = REVIEWED_PACK_LABELS): T {
  const allergies = effectiveAllergies(inputs.prefs);
  if (!allergies.length) return inputs;
  const end = labelHorizon(inputs.prefs, inputs.startDate, today);
  const firstShopOn = inputs.startDate > today ? inputs.startDate : today;
  const byIngredient = new Map<string, Offer[]>();
  for (const [id, options] of inputs.offers.byIngredient) {
    const safe = options.filter(o => id === o.ingredientId && !inputs.offers.staleChains.includes(o.chain) && offerValidOnDate(o, firstShopOn) && inputs.prefs.storeIds.includes(o.storeId ?? "") &&
      packLabelCovers(o, allergies, today, end, reviews));
    if (safe.length && inputs.ingredients.has(id)) byIngredient.set(id, safe);
  }
  if (!byIngredient.size) throw labelHold(inputs.prefs);
  return { ...inputs, prefs: { ...inputs.prefs, pantry: [] },
    ingredients: new Map([...inputs.ingredients].filter(([id]) => byIngredient.has(id))),
    offers: { byIngredient, staleChains: inputs.offers.staleChains } };
}

/** Each checkout price covers its own shopping day. The pack declaration covers the menu through consumption. */
export function assertReviewedLines(inputs: Inventory, lines: readonly GroceryLine[], today = labelDay(),
  reviews: readonly PackLabel[] = REVIEWED_PACK_LABELS): void {
  const allergies = effectiveAllergies(inputs.prefs);
  for (const line of lines) {
    if (line.ingredientId !== line.offer.ingredientId ||
        rejectedIdentity(line.ingredientId, line.offer.name, line.offer.productId)) {
      throw new HttpError(409, "invalid_product_identity", "A selected product does not match its ingredient.");
    }
  }
  if (!allergies.length) return;
  const end = labelHorizon(inputs.prefs, inputs.startDate, today);
  for (const line of lines) {
    const purchaseDay = line.shopOn > today ? line.shopOn : today;
    if (line.ingredientId !== line.offer.ingredientId || line.priceSource === "baseline" ||
      !offerValidOnDate(line.offer, purchaseDay) || inputs.offers.staleChains.includes(line.offer.chain) ||
      !inputs.prefs.storeIds.includes(line.offer.storeId ?? "") || !packLabelCovers(line.offer, allergies, today, end, reviews)) throw labelHold(inputs.prefs);
  }
}

export function assertReviewedBasket(inputs: Inventory, plan: PlanDraft, grocery: GroceryResult, today = labelDay(),
  reviews: readonly PackLabel[] = REVIEWED_PACK_LABELS): void {
  assertReviewedLines(inputs, grocery.lines, today, reviews);
  if (!effectiveAllergies(inputs.prefs).length) return;
  const offered = new Set(grocery.lines.map(l => l.ingredientId));
  for (const r of [...plan.recipes, ...(plan.little ?? []).flatMap(m => m.recipes)]) {
    if ([...r.ingredients, ...(r.addOns ?? []).flatMap(a => a.ingredients)].some(i => !offered.has(i.ingredientId))) throw labelHold(inputs.prefs);
  }
  if (!grocery.lines.length || grocery.missing.length ||
    auditSavedGroceryCoverage(plan, inputs.ingredients, householdPortions(inputs.prefs), grocery, new Set()).length) throw labelHold(inputs.prefs);
}
