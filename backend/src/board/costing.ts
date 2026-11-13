import { z } from "zod";
import { buildGroceryList } from "../domain/grocery.js";
import { auditBasket } from "./controller.js";
import { loadIngredients, loadOffers, type StoreInfo } from "../planner/data.js";
import { db, must } from "../supabase.js";
import type { Offer, PlanDraft, RecipeIngredient } from "../domain/types.js";

/** Only actual mapped Varna stores and current non-forecast quotes may support local SEO costing. */
export async function localCostingContext(today: string) {
  const rows = must(await db().from("stores").select("id, chain_code, name, city")
    .or("city.ilike.Варна,city.ilike.Varna").order("id").limit(20), "Varna pricing stores") as
    {id: string; chain_code: string; name: string; city: string}[];
  // One store per chain is enough for a local price trend; loading every Varna store timed out the offers query.
  const perChain = new Map<string, typeof rows[number]>();
  for (const r of rows) if (!perChain.has(r.chain_code)) perChain.set(r.chain_code, r);
  const stores: StoreInfo[] = [...perChain.values()].map((r) => ({id: r.id, chain: r.chain_code, name: r.name, city: r.city}));
  const ingredients = await loadIngredients();
  if (!stores.length) return {stores, ingredients, offers: new Map<string, Offer[]>(), pricedIds: [] as string[]};
  const data = await loadOffers(stores, today);
  const offers = new Map([...data.byIngredient].map(([id, quotes]) => [id,
    quotes.filter((q) => q.source !== "baseline" && !data.staleChains.includes(q.chain))] as const).filter(([, q]) => q.length));
  return {stores, ingredients, offers, pricedIds: [...offers.keys()]};
}

export function costingItemsSchema(ids: string[]) {
  return z.array(z.object({ ingredientId: z.enum(ids.length ? ids as [string, ...string[]] : ["__unavailable__"]),
    quantityPerPortion: z.number().positive().max(2000), unit: z.enum(["g", "ml", "pc"]) })).max(20);
}

export async function costTrend(items: RecipeIngredient[], context: Awaited<ReturnType<typeof localCostingContext>>, today: string) {
  if (!items.length || !context.pricedIds.length) return null;
  const seen = new Set<string>();
  for (const i of items) {
    const ing = context.ingredients.get(i.ingredientId);
    if (!ing || !context.pricedIds.includes(i.ingredientId) || seen.has(i.ingredientId) ||
      (ing.baseUnit === "pc" ? i.unit !== "pc" || i.quantityPerPortion > 12 : i.unit !== (ing.baseUnit === "kg" ? "g" : "ml"))) return null;
    seen.add(i.ingredientId);
  }
  const plan: PlanDraft = {recipes: [{id: "trend", name: "Trend costing draft", mealType: "dinner", ingredients: items,
    steps: [], prepMinutes: 0, difficulty: "novice", cuisine: "international", kcalPerPortion: 0}],
    days: [{day: 0, meals: [{mealType: "dinner", recipeId: "trend"}]}], notes: []};
  const grocery = buildGroceryList(plan, context.ingredients, context.offers, 1, today, true);
  if (grocery.missing.length || grocery.late.length) return null;
  const audit = await auditBasket({grocery}, 10000);
  return { ...audit, priced_on: today, city: "Varna", portions: 1,
    basis: "Modelled whole-pack checkout basket, not a receipt or consumed-ingredient cost. Recipe quantities require editorial review.",
    lines: grocery.lines.map((l) => ({ingredient_id: l.ingredientId, store_id: l.offer.storeId,
      chain: l.offer.chain, product: l.offer.name, packs: l.packs, pack_size: l.offer.packSize, cost_eur: l.cost})) };
}
