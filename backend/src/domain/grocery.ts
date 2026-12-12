/**
 * Deterministic grocery maths: quantities, pack rounding, cheapest-offer selection, shopping
 * trips, expiration routing ("cook by") and the transparent cost breakdown shown in the app.
 */
import { effectivePrice, type Ingredient, type Offer, type PlanDraft, type Perishability, type PriceSource,
  type RecipeIngredient, type RecipeUnit, type BaseUnit } from "./types.js";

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

/**
 * Fresh meat and fresh fish keep only 1-2 days in the fridge, but households freeze them on shopping day: frozen, they
 * keep the whole weekly trip. Without this, meat could only be planned for the first two days of every week.
 */
export const FREEZER_DAYS = 7;
export const freezable = (ing: Pick<Ingredient, "category" | "perishability">) =>
  ing.perishability !== "stable" && (ing.category === "meat" || ing.category === "fish");
/** Days an ingredient can be used after shopping, counting the freezer for meat and fish. */
export const usableDays = (ing: Pick<Ingredient, "category" | "perishability" | "shelfLifeDays">) =>
  freezable(ing) ? Math.max(ing.shelfLifeDays, FREEZER_DAYS) : ing.shelfLifeDays;

/**
 * When an ingredient bought at the start of a trip must be eaten (or frozen), for a need whose last day is `lastDay`.
 * The one rule for the shopping list and for a swapped menu's additions, so both agree on what is late.
 */
export function freshness(ing: Ingredient, tripStart: number, lastDay: number, startDate: string):
  { cookBy: string | null; freezeBy: string | null; late: { ingredientId: string; day: number; cookBy: string } | null } {
  if (ing.perishability === "stable") return { cookBy: null, freezeBy: null, late: null };
  const freshOffset = tripStart + ing.shelfLifeDays - 1;
  const cookByOffset = tripStart + usableDays(ing) - 1;
  return {
    // Highly perishable items must be cooked by the last day they are used (never later than spoilage).
    cookBy: addDays(startDate, Math.min(cookByOffset, lastDay)),
    freezeBy: lastDay > freshOffset && freezable(ing) ? addDays(startDate, freshOffset) : null,
    late: lastDay > cookByOffset ? { ingredientId: ing.id, day: lastDay, cookBy: addDays(startDate, cookByOffset) } : null,
  };
}

/** Stable items are bought once on the first trip; perishables on the trip that covers the meal. */
export function tripFor(ing: Ingredient, day: number, totalDays: number): number {
  const lastsWholePlan = ing.perishability === "stable" || ing.shelfLifeDays >= totalDays + 2;
  return lastsWholePlan ? 0 : Math.floor(day / TRIP_LENGTH_DAYS);
}

/**
 * Route whole days within a weekly trip. A food that cannot be frozen takes precedence
 * over a shorter fridge date on meat that the shopping list explicitly routes to the freezer.
 */
export function frontLoadPerishables(plan: PlanDraft, ingredients: Map<string, Ingredient>): PlanDraft {
  const recipes = new Map(plan.recipes.map(r => [r.id, r]));
  const urgency = (day: PlanDraft["days"][number]) => {
    let deadline = Infinity, fridge = Infinity;
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      if (!recipe) continue;
      for (const item of [...recipe.ingredients, ...(recipe.addOns ?? []).flatMap(a => a.ingredients)]) {
        const ing = ingredients.get(item.ingredientId);
        if (!ing || ing.perishability === "stable") continue;
        deadline = Math.min(deadline, usableDays(ing));
        fridge = Math.min(fridge, ing.shelfLifeDays);
      }
    }
    return { deadline, fridge };
  };
  const ordered = [...plan.days].sort((a, b) => a.day - b.day);
  const out: PlanDraft["days"] = [];
  for (let start = 0; start < ordered.length; start += TRIP_LENGTH_DAYS) {
    const window = ordered.slice(start, start + TRIP_LENGTH_DAYS).map((d, i) => ({ d, i, ...urgency(d) }));
    window.sort((a, b) => a.deadline - b.deadline || a.fridge - b.fridge || a.i - b.i);
    window.forEach((w, k) => out.push({ ...w.d, day: start + k }));
  }
  const candidate = { ...plan, days: out };
  // Match shopping-list deadlines, including children's menus and household add-ons.
  // Keep the original order if the heuristic introduces a new late item or makes its last use later.
  const lateUses = (p: PlanDraft) => new Map(computeNeeds(p, ingredients, 1).flatMap(n => {
    const ing = ingredients.get(n.ingredientId)!;
    return ing.perishability !== "stable" && n.lastDay >= n.trip * TRIP_LENGTH_DAYS + usableDays(ing)
      ? [[n.trip + ":" + n.ingredientId, n.lastDay] as const] : [];
  }));
  const after = lateUses(candidate);
  if (after.size) {
    const before = lateUses(plan);
    for (const [key, last] of after) if (last > (before.get(key) ?? -1)) return plan;
  }
  return candidate;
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
  const add = (item: RecipeIngredient, eaters: number, day: number) => {
    const ing = ingredients.get(item.ingredientId);
    if (!ing) return;
    const trip = tripFor(ing, day, totalDays);
    const key = `${ing.id}:${trip}`;
    const qty = toBaseQuantity(item.quantityPerPortion, item.unit) * eaters;
    const need = needs.get(key) ?? { ingredientId: ing.id, trip, quantity: 0, firstDay: day, lastDay: day };
    need.quantity += qty;
    need.firstDay = Math.min(need.firstDay, day);
    need.lastDay = Math.max(need.lastDay, day);
    needs.set(key, need);
  };
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const recipe = recipes.get(meal.recipeId);
      if (!recipe) continue;
      // The shared base feeds everyone; each add-on only its diet group.
      for (const item of recipe.ingredients) add(item, portions, day.day);
      for (const a of recipe.addOns ?? []) for (const item of a.ingredients) add(item, a.portions, day.day);
    }
  }
  // Babies and toddlers eat their own menu: every quantity there is for one child.
  for (const menu of plan.little ?? []) {
    const own = new Map(menu.recipes.map((r) => [r.id, r]));
    for (const day of menu.days) for (const meal of day.meals) {
      for (const item of own.get(meal.recipeId)?.ingredients ?? []) add(item, menu.children, day.day);
    }
  }
  return [...needs.values()];
}

export interface GroceryLine {
  ingredientId: string;
  /** Distinguishes countable eggs from kg/l bulk when upgrading product quality. */
  baseUnit?: BaseUnit;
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
  /** Meat or fish used after its fridge life: freeze it by this date (shopping day) and thaw it the day before. */
  freezeBy?: string | null;
  leftover: number; // base units bought but not used
  priceSource: PriceSource;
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

export function chooseOffer(quantity: number, offers: Offer[], avoidLowQuality: boolean, baseUnit?: BaseUnit): { offer: Offer; packs: number } | null {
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
    // Reject wholesale sacks and cartons only for kg/l ingredients, never for piece goods (e.g. eggs).
    // Unknown-unit direct callers retain the previous fractional-quantity heuristic.
    const bulkTooLarge = !offer.soldByWeight && offer.packSize >= 10 && packs * offer.packSize > quantity * 3 + EPS;
    if (bulkTooLarge && (baseUnit === "kg" || baseUnit === "l" ||
        (baseUnit === undefined && !Number.isInteger(quantity)))) continue;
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
    // Individual pieces (especially eggs) cannot be bought as fractions of a piece.
    // Keep fractional serving maths inside computeNeeds; round ONLY physical grocery needs up.
    const quantityNeeded = ing.baseUnit === "pc" ? Math.ceil(need.quantity - EPS) : need.quantity;
    const tripStart = need.trip * TRIP_LENGTH_DAYS;
    const shopOn = addDays(startDate, tripStart);
    const choice = chooseOffer(quantityNeeded, offersForShoppingDate(offersByIngredient.get(need.ingredientId) ?? [], shopOn), avoidLowQuality, ing.baseUnit);
    if (!choice) {
      missing.push(need.ingredientId);
      continue;
    }
    const { cookBy, freezeBy, late: spoils } = freshness(ing, tripStart, need.lastDay, startDate);
    if (spoils) late.push(spoils);
    const unitPrice = effectivePrice(choice.offer);
    lines.push({
      ingredientId: ing.id,
      baseUnit: ing.baseUnit,
      trip: need.trip,
      shopOn,
      offer: choice.offer,
      packs: choice.packs,
      quantityNeeded,
      unitPrice: round2(unitPrice),
      cost: round2(choice.packs * unitPrice),
      regularCost: round2(choice.packs * choice.offer.price),
      isPromo: choice.offer.promoPrice !== null && choice.offer.promoPrice < choice.offer.price,
      risk: ing.perishability,
      cookBy,
      ...(freezeBy ? { freezeBy } : {}),
      leftover: choice.packs * choice.offer.packSize - quantityNeeded,
      priceSource: choice.offer.source,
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
  // Only the shops already on the list: a slightly better product is not worth a trip to one more shop.
  const shops = new Set(lines.map((l) => storeKey(l.offer)));
  const limit = budget * (1 - reserveShare);
  let total = lines.reduce((s, l) => s + l.cost, 0);
  let upgrades = 0;
  for (;;) {
    let best: { index: number; offer: Offer; packs: number; cost: number; ratio: number } | null = null;
    lines.forEach((line, index) => {
      const currentQ = line.offer.qualityScore ?? 50;
      for (const o of offersByIngredient.get(line.ingredientId) ?? []) {
        if (!validOffer(o) || !offerValidOnDate(o, line.shopOn) || o.lowQuality || (o.qualityScore ?? 50) <= currentQ ||
          !shops.has(storeKey(o))) continue;
        // Reuse the initial basket's pack guard: a premium item cannot force a wholesale sack.
        const selected = chooseOffer(line.quantityNeeded, [o], false, line.baseUnit);
        if (!selected) continue;
        const { offer, packs } = selected;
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

// How the freezer note starts in each language; a saved plan's note is recognised by it when a swap rebuilds it.
const FREEZE_NOTE_START = { bg: "Замрази в деня на пазаруване:", en: "Freeze on shopping day:" } as const;
const isFreezeNote = (note: string) => note.startsWith(FREEZE_NOTE_START.bg) || note.startsWith(FREEZE_NOTE_START.en);
const freezeNote = (items: string[], locale: "bg" | "en") => locale === "bg"
  ? `${FREEZE_NOTE_START.bg} ${items.join(", ")}. Размрази в хладилника вечерта преди ястието.`
  : `${FREEZE_NOTE_START.en} ${items.join(", ")}. Thaw it in the fridge the evening before the meal.`;

/** One note naming the meat and fish to put in the freezer on shopping day. */
export function freezeNotes(grocery: Pick<GroceryResult, "lines">, name: (ingredientId: string) => string, locale: "bg" | "en"): string[] {
  const items = [...new Set(grocery.lines.filter((l) => l.freezeBy).map((l) => name(l.ingredientId)))];
  return items.length ? [freezeNote(items, locale)] : [];
}

/**
 * A saved plan's notes with the freezer note rebuilt for the meat and fish that now wait past their fridge life.
 * A swap changes which those are: the note keeps its place, appears when it was missing, and goes when nothing waits.
 */
export function withFreezeNote(
  notes: readonly string[], ingredientIds: readonly string[], name: (ingredientId: string) => string, locale: "bg" | "en",
): string[] {
  const at = notes.findIndex(isFreezeNote);
  const rest = notes.filter((note) => !isFreezeNote(note));
  const items = [...new Set(ingredientIds.map(name))];
  if (!items.length) return rest;
  const note = freezeNote(items, locale);
  return at < 0 ? [...rest, note] : [...rest.slice(0, at), note, ...rest.slice(at)];
}
