/**
 * Deterministic grocery maths: quantities, pack rounding, cheapest-offer selection, shopping
 * trips, expiration routing ("cook by") and the transparent cost breakdown shown in the app.
 */
import { effectivePrice, type Ingredient, type Offer, type PlanDraft, type Perishability, type PriceSource,
  type RecipeUnit, type BaseUnit } from "./types.js";

export const TRIP_LENGTH_DAYS = 7;
const EPS = 1e-9;

export function toBaseQuantity(quantity: number, unit: RecipeUnit): number {
  return unit === "pc" ? quantity : quantity / 1000; // g -> kg, ml -> l (density 1)
}

export const addDays = (isoDate: string, days: number): string => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Stable items are bought once on the first trip; perishables on the trip that covers the meal. */
export function tripFor(ing: Ingredient, day: number, totalDays: number): number {
  const lastsWholePlan = ing.perishability === "stable" || ing.shelfLifeDays >= totalDays + 2;
  return lastsWholePlan ? 0 : Math.floor(day / TRIP_LENGTH_DAYS);
}

/**
 * Expiration routing: inside each shopping trip, reorder days so the ones that use the most
 * perishable ingredients come first. Whole days move together, so every day stays a coherent
 * menu. Clearance meat and fresh dairy end up in the first 24-48 hours after shopping.
 */
export function frontLoadPerishables(plan: PlanDraft, ingredients: Map<string, Ingredient>): PlanDraft {
  const recipes = new Map(plan.recipes.map((r) => [r.id, r]));
  const urgency = (dayIndex: number): number => {
    const day = plan.days[dayIndex];
    let min = Number.POSITIVE_INFINITY;
    for (const meal of day?.meals ?? []) {
      for (const item of recipes.get(meal.recipeId)?.ingredients ?? []) {
        const ing = ingredients.get(item.ingredientId);
        if (ing && ing.perishability !== "stable") min = Math.min(min, ing.shelfLifeDays);
      }
    }
    return min;
  };
  const ordered = [...plan.days].sort((a, b) => a.day - b.day);
  const out: PlanDraft["days"] = [];
  for (let start = 0; start < ordered.length; start += TRIP_LENGTH_DAYS) {
    const window = ordered.slice(start, start + TRIP_LENGTH_DAYS).map((d, i) => ({ d, i, u: urgency(plan.days.indexOf(d)) }));
    window.sort((a, b) => a.u - b.u || a.i - b.i);
    window.forEach((w, k) => out.push({ ...w.d, day: start + k }));
  }
  return { ...plan, days: out };
}

export interface Need {
  ingredientId: string;
  trip: number;
  quantity: number; // base units, whole household
  firstDay: number;
  lastDay: number;
}

/** Sum the household's need per ingredient and shopping trip. */
export function computeNeeds(plan: PlanDraft, ingredients: Map<string, Ingredient>, portions: number): Need[] {
  const recipes = new Map(plan.recipes.map((r) => [r.id, r]));
  const totalDays = plan.days.length;
  const needs = new Map<string, Need>();
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      if (!recipe) continue;
      // The shared base feeds everyone; each add-on only its diet group.
      const items = [
        ...recipe.ingredients.map((item) => ({ item, portions })),
        ...(recipe.addOns ?? []).flatMap((a) => a.ingredients.map((item) => ({ item, portions: a.portions }))),
      ];
      for (const { item, portions: eaters } of items) {
        const ing = ingredients.get(item.ingredientId);
        if (!ing) continue;
        const trip = tripFor(ing, day.day, totalDays);
        const key = `${ing.id}:${trip}`;
        const qty = toBaseQuantity(item.quantityPerPortion, item.unit) * eaters;
        const need = needs.get(key) ?? { ingredientId: ing.id, trip, quantity: 0, firstDay: day.day, lastDay: day.day };
        need.quantity += qty;
        need.firstDay = Math.min(need.firstDay, day.day);
        need.lastDay = Math.max(need.lastDay, day.day);
        needs.set(key, need);
      }
    }
  }
  return [...needs.values()];
}

export interface GroceryLine {
  ingredientId: string;
  trip: number;
  shopOn: string;
  offer: Offer;
  packs: number;
  quantityNeeded: number;
  unitPrice: number; // per pack actually paid
  cost: number;
  regularCost: number;
  isPromo: boolean;
  risk: Perishability;
  cookBy: string | null;
  leftover: number; // base units bought but not used
  priceSource: PriceSource;
  baseUnit?: BaseUnit; // enables unit-aware bulk-pack checks during later quality upgrades
}

function validOffer(o: Offer): boolean {
  return Number.isFinite(o.packSize) && o.packSize > 0 && Number.isFinite(o.price) && o.price > 0 &&
    (o.promoPrice === null || (Number.isFinite(o.promoPrice) && o.promoPrice > 0 && o.promoPrice <= o.price));
}

/** A dated quote cannot finance a shopping trip after its advertised validity ends. */
export function offerValidOnDate(o: Offer, date: string): boolean {
  return o.validTo == null || (/^\d{4}-\d{2}-\d{2}$/.test(o.validTo) && o.validTo >= date);
}

/**
 * Prefer valid quotes. If none cover a future trip, project the last regular price for at most 30 days,
 * explicitly as a baseline estimate. Never carry an expired discount/card price into that projection.
 * Availability and future shelf prices still need checking; this is a forecast, not a retailer promise.
 */
export function offersForShoppingDate(offers: Offer[], date: string): Offer[] {
  const usable = offers.filter(validOffer);
  const current = usable.filter((o) => offerValidOnDate(o, date));
  if (current.length) return current;
  const on = Date.parse(`${date}T00:00:00Z`);
  return usable.filter((o) => {
    if (!o.validTo || !/^\d{4}-\d{2}-\d{2}$/.test(o.validTo)) return false;
    const age = (on - Date.parse(`${o.validTo}T00:00:00Z`)) / 86400000;
    return age > 0 && age <= 30;
  }).map((o) => ({ ...o, promoPrice: null, loyaltyPrice: null, validTo: null, source: "baseline" }));
}


/**
 * Cheapest way to cover `quantity` from the available packs: the number of packs is rounded up,
 * so a 10 kg METRO sack loses to a 1 kg Lidl bag when the household needs 800 g. Low-quality
 * products are only used when nothing else covers the ingredient and the user allows it.
 */

/** Weighed goods are bought to the nearest 50 g above the need, never less than 100 g. */
export const WEIGH_STEP = 0.05;
export const MIN_WEIGHED = 0.1;

/**
 * A weighed offer as the one "pack" the shopper takes home: exactly the needed weight (rounded up to 50 g), priced
 * from the per-kg shelf price. Packed offers are returned unchanged.
 */
export function weighOut(offer: Offer, quantity: number): Offer {
  if (!offer.soldByWeight) return offer;
  const weight = Math.max(MIN_WEIGHED, Math.ceil(quantity / WEIGH_STEP - EPS) * WEIGH_STEP);
  const scale = weight / offer.packSize;
  const r = (n: number) => Math.round(n * scale * 100) / 100;
  return {
    ...offer,
    packSize: Math.round(weight * 1000) / 1000,
    price: r(offer.price),
    promoPrice: offer.promoPrice === null ? null : r(offer.promoPrice),
    loyaltyPrice: offer.loyaltyPrice == null ? offer.loyaltyPrice : r(offer.loyaltyPrice),
  };
}

/**
 * Avoid absurd retailer bulk packs for normal household needs. The surplus
 * cap is deliberately in base units (kg/l vs pieces): a 10-egg carton can be
 * sensible for two eggs, but a 10 kg onion sack for 800 g is not.
 *
 * If only excessive packs are offered, do not silently buy them: return
 * missing-price/offer status and request a sensible store offer instead.
 */
export function plausiblePurchaseQuantity(
  quantity: number,
  offer: Offer,
  packs: number,
  unit: BaseUnit = "kg",
): boolean {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isSafeInteger(packs) || packs < 1) return false;
  if (offer.soldByWeight) return true;
  const surplus = packs * offer.packSize - quantity;
  if (!Number.isFinite(surplus) || surplus < -EPS) return false;
  // 12-egg cartons and ordinary pantry packages are acceptable; prevent
  // extreme sacks without restricting common 2–5 kg family purchases.
  const allowance = unit === "pc" ? Math.max(12, quantity * 2) : Math.max(5, quantity * 3);
  return surplus <= allowance + EPS;
}

export function chooseOffer(quantity: number, offers: Offer[], avoidLowQuality: boolean,
  unit: BaseUnit = "kg"): { offer: Offer; packs: number } | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  let pool = offers.filter(validOffer);
  if (avoidLowQuality) {
    const good = pool.filter((o) => !o.lowQuality);
    if (good.length) pool = good;
  }
  let best: { offer: Offer; packs: number; cost: number; waste: number } | null = null;
  for (const listed of pool) {
    const offer = weighOut(listed, quantity);
    const packs = offer.soldByWeight ? 1 : Math.max(1, Math.ceil(quantity / offer.packSize - EPS));
    if (!plausiblePurchaseQuantity(quantity, offer, packs, unit)) continue;
    const cost = packs * effectivePrice(offer);
    const waste = packs * offer.packSize - quantity;
    const better =
      !best ||
      cost < best.cost - 0.005 ||
      (Math.abs(cost - best.cost) <= 0.005 &&
        (waste < best.waste - EPS || (Math.abs(waste - best.waste) <= EPS &&
          (offer.qualityScore ?? 50) > (best.offer.qualityScore ?? 50))));
    if (better) best = { offer, packs, cost, waste };
  }
  return best ? { offer: best.offer, packs: best.packs } : null;
}

export interface GroceryResult {
  lines: GroceryLine[];
  missing: string[]; // ingredient ids with no purchasable offer
  late: { ingredientId: string; day: number; cookBy: string }[]; // used after it would spoil
  total: number;
  regularTotal: number;
  savings: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildGroceryList(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  offersByIngredient: Map<string, Offer[]>,
  portions: number,
  startDate: string,
  avoidLowQuality: boolean,
  atHome: Set<string> = new Set(),
): GroceryResult {
  const lines: GroceryLine[] = [];
  const missing: string[] = [];
  const late: GroceryResult["late"] = [];
  for (const need of computeNeeds(plan, ingredients, portions)) {
    if (atHome.has(need.ingredientId)) continue; // already in the pantry
    const ing = ingredients.get(need.ingredientId)!;
    const tripStart = need.trip * TRIP_LENGTH_DAYS;
    const shopOn = addDays(startDate, tripStart);
    const choice = chooseOffer(need.quantity, offersForShoppingDate(offersByIngredient.get(need.ingredientId) ?? [], shopOn), avoidLowQuality, ing.baseUnit);
    if (!choice) {
      missing.push(need.ingredientId);
      continue;
    }
    const cookByOffset = ing.perishability === "stable" ? null : tripStart + ing.shelfLifeDays - 1;
    if (cookByOffset !== null && need.lastDay > cookByOffset) {
      late.push({ ingredientId: ing.id, day: need.lastDay, cookBy: addDays(startDate, cookByOffset) });
    }
    const unitPrice = effectivePrice(choice.offer);
    lines.push({
      ingredientId: ing.id,
      trip: need.trip,
      shopOn,
      offer: choice.offer,
      packs: choice.packs,
      quantityNeeded: need.quantity,
      unitPrice: round2(unitPrice),
      cost: round2(choice.packs * unitPrice),
      regularCost: round2(choice.packs * choice.offer.price),
      isPromo: choice.offer.promoPrice !== null && choice.offer.promoPrice < choice.offer.price,
      risk: ing.perishability,
      // Highly perishable items must be cooked by the last day they are used (never later than spoilage).
      cookBy: cookByOffset === null ? null : addDays(startDate, Math.min(cookByOffset, need.lastDay)),
      leftover: choice.packs * choice.offer.packSize - need.quantity,
      priceSource: choice.offer.source,
      baseUnit: ing.baseUnit,
    });
  }
  const total = round2(lines.reduce((s, l) => s + l.cost, 0));
  const regularTotal = round2(lines.reduce((s, l) => s + l.regularCost, 0));
  return { lines, missing, late, total, regularTotal, savings: round2(regularTotal - total) };
}

/**
 * "If the budget allows, favour higher-tier products": after the cheapest list fits the budget,
 * spend the remaining headroom (minus a safety reserve for price changes at the till) on the
 * upgrades with the best quality gain per extra euro. Low-quality products are never upgrade
 * targets; a free or cheaper upgrade (same cost, better product) is always taken.
 */
export function upgradeQuality(
  result: GroceryResult,
  offersByIngredient: Map<string, Offer[]>,
  budget: number,
  reserveShare = 0.05,
): GroceryResult & { upgrades: number } {
  const lines = result.lines.map((l) => ({ ...l }));
  const limit = budget * (1 - reserveShare);
  let total = lines.reduce((s, l) => s + l.cost, 0);
  let upgrades = 0;
  for (;;) {
    let best: { index: number; offer: Offer; packs: number; cost: number; ratio: number } | null = null;
    lines.forEach((line, index) => {
      const currentQ = line.offer.qualityScore ?? 50;
      for (const o of offersByIngredient.get(line.ingredientId) ?? []) {
        if (!validOffer(o) || !offerValidOnDate(o, line.shopOn) || o.lowQuality || (o.qualityScore ?? 50) <= currentQ) continue;
        // Preserve weighed quantities and date validity when upgrading quality.
        const offer = weighOut(o, line.quantityNeeded);
        const packs = offer.soldByWeight ? 1 : Math.max(1, Math.ceil(line.quantityNeeded / offer.packSize - EPS));
        if (!plausiblePurchaseQuantity(line.quantityNeeded, offer, packs, line.baseUnit ?? "kg")) continue;
        const cost = packs * effectivePrice(offer);
        const extra = cost - line.cost;
        if (extra > EPS && total + extra > limit + 1e-9) continue;
        const gain = (o.qualityScore ?? 50) - currentQ;
        const ratio = extra <= 0.005 ? Number.POSITIVE_INFINITY : gain / extra;
        if (!best || ratio > best.ratio) best = { index, offer, packs, cost, ratio };
      }
    });
    if (!best) break;
    const { index, offer, packs, cost } = best as { index: number; offer: Offer; packs: number; cost: number };
    const line = lines[index]!;
    total += cost - line.cost;
    const unitPrice = effectivePrice(offer);
    Object.assign(line, {
      offer, packs, unitPrice: round2(unitPrice), cost: round2(cost), regularCost: round2(packs * offer.price),
      isPromo: offer.promoPrice !== null && offer.promoPrice < offer.price,
      leftover: packs * offer.packSize - line.quantityNeeded, priceSource: offer.source,
    });
    upgrades++;
  }
  const newTotal = round2(lines.reduce((s, l) => s + l.cost, 0));
  const regularTotal = round2(lines.reduce((s, l) => s + l.regularCost, 0));
  return { ...result, lines, total: newTotal, regularTotal, savings: round2(regularTotal - newTotal), upgrades };
}

/** Cheapest price per base unit for each ingredient — the table the Chef agent plans with. */
export interface UnitPrice {
  perUnit: number;
  promo: boolean;
  estimated: boolean;
  atHome?: boolean; // a pantry staple the household already has (0 EUR)
}

export function bestUnitPrices(offersByIngredient: Map<string, Offer[]>, avoidLowQuality: boolean) {
  const result = new Map<string, UnitPrice>();
  for (const [id, offers] of offersByIngredient) {
    let pool = offers.filter(validOffer);
    if (avoidLowQuality && pool.some((o) => !o.lowQuality)) pool = pool.filter((o) => !o.lowQuality);
    let best: UnitPrice | null = null;
    for (const o of pool) {
      const perUnit = effectivePrice(o) / o.packSize;
      if (!best || perUnit < best.perUnit) {
        best = { perUnit, promo: o.promoPrice !== null, estimated: o.source === "baseline" };
      }
    }
    if (best) result.set(id, best);
  }
  return result;
}

/** Where a line is bought: the store, or the chain for chain-wide prices. */
export const storeKey = (o: Offer): string => o.storeId ?? o.chain;

/**
 * Fewer shops: a store is dropped from the list when everything it supplies can be bought in the other chosen
 * stores for at most `max(minSaving, share × total)` more, still within the budget and with nothing missing or late.
 * A trip to one more shop costs time and fares, so saving a euro or two there is not worth it. Repeats until no
 * store can go; returns the list and the offers it was built from (for the quality upgrade).
 */
export function consolidateStores(
  plan: PlanDraft,
  ingredients: Map<string, Ingredient>,
  offersByIngredient: Map<string, Offer[]>,
  portions: number,
  startDate: string,
  avoidLowQuality: boolean,
  atHome: Set<string>,
  budget: number,
  opts: { minSaving?: number; share?: number } = {},
): { grocery: GroceryResult; offers: Map<string, Offer[]> } {
  const minSaving = opts.minSaving ?? 2;
  const share = opts.share ?? 0.03;
  let offers = offersByIngredient;
  let grocery = buildGroceryList(plan, ingredients, offers, portions, startDate, avoidLowQuality, atHome);
  if (grocery.missing.length || grocery.late.length) return { grocery, offers };
  for (;;) {
    const used = [...new Set(grocery.lines.map((l) => storeKey(l.offer)))];
    if (used.length <= 1) break;
    const allowance = Math.max(minSaving, share * grocery.total);
    let best: { grocery: GroceryResult; offers: Map<string, Offer[]> } | null = null;
    for (const store of used) {
      const without = new Map([...offers].map(([id, list]) => [id, list.filter((o) => storeKey(o) !== store)]));
      const g = buildGroceryList(plan, ingredients, without, portions, startDate, avoidLowQuality, atHome);
      if (g.missing.length || g.late.length || g.total > budget || g.total - grocery.total > allowance + EPS) continue;
      if (!best || g.total < best.grocery.total) best = { grocery: g, offers: without };
    }
    if (!best) break;
    ({ grocery, offers } = best);
  }
  return { grocery, offers };
}
