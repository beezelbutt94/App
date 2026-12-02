import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { checkFeasibility, generatePlan, storedRecipe } from "../src/planner/generate.js";
import { assembleOffers, nationalMedians, staleChainsOf, usableBaselines, withEstimates } from "../src/planner/data.js";
import { shortLifeIngredients } from "../src/board/guards.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import { householdPortions } from "../src/domain/household.js";
import { prefs } from "../test/fixtures.js";
import type { Ingredient, Preferences } from "../src/domain/types.js";
import { projectWeek } from "../../web/lib/mealPlanView.ts";
import sourceReference from "../../web/content/culinaryReferences.json";

const dataset = JSON.parse(readFileSync("qa/recipe-screenshots/snapshot.json", "utf8"));
function unpack(keys: string[], rows: unknown[][]) {
  return rows.map(row => Object.fromEntries(keys.map((key, index) => [key, row[index]])));
}
const snapshot = {
  ...dataset,
  offers: unpack(dataset.offerFields, dataset.offers),
  ingredients: unpack(dataset.ingredientFields, dataset.ingredients),
  baseline: unpack(dataset.baselineFields, dataset.baseline),
};
type RetailSnapshot = typeof snapshot;
function ingredientsFromSnapshot(s: RetailSnapshot): Map<string, Ingredient> {
  return new Map(s.ingredients.map((r) => [String(r.id), {
    id: String(r.id), nameEn: String(r.name_en), nameBg: String(r.name_bg), category: String(r.category),
    baseUnit: r.base_unit as Ingredient["baseUnit"], perishability: r.perishability as Ingredient["perishability"],
    shelfLifeDays: Number(r.shelf_life_days), allergens: (r.allergens as string[]) ?? [],
    isAnimal: Boolean(r.is_animal), isMeat: Boolean(r.is_meat), isFish: Boolean(r.is_fish), isPork: Boolean(r.is_pork),
    kcalPerUnit: r.kcal_per_base_unit === null ? null : Number(r.kcal_per_base_unit),
    proteinPerUnit: r.protein_g_per_base_unit === null ? null : Number(r.protein_g_per_base_unit),
    carbsPerUnit: r.carbs_g_per_base_unit === null ? null : Number(r.carbs_g_per_base_unit),
    fatPerUnit: r.fat_g_per_base_unit === null ? null : Number(r.fat_g_per_base_unit),
  }]));
}

Object.assign(process.env, {
  PLANNER: "library", SUPABASE_URL: "http://localhost:1", PUBLIC_BASE_URL: "http://localhost:1",
  SUPABASE_SECRET_KEY: "offline-fixture-credential-never-used", CRON_SECRET: "offline-fixture-credential-never-used",
});
globalThis.fetch = async () => { throw new Error("The isolated planner must never reach an outside service"); };
const cases: [string, Partial<Preferences>][] = [
  ["family", {adults:2, children:2, childrenAges:[5,1], budgetEur:300}],
  ["omnivore", {budgetEur:150}], ["vegetarian", {diet:"vegetarian",budgetEur:150}],
  ["vegan",{diet:"vegan",budgetEur:150}], ["pescatarian",{diet:"pescatarian",budgetEur:150}],
  ["gluten-free",{diet:"gluten_free",budgetEur:150}], ["egg-allergy",{allergies:["eggs"],budgetEur:150}],
  ["milk-allergy",{allergies:["milk"],budgetEur:150}], ["single-person-dinners",{adults:1,mealsPerDay:1,budgetEur:80}],
  ["tight-budget",{budgetEur:35}],
];
const ingredients=shortLifeIngredients(ingredientsFromSnapshot(snapshot));
const stores=snapshot.stores;
const chains=[...new Set<string>(stores.map(s=>s.chain))];
const stale=staleChainsOf(chains,chains.map(()=>snapshot.fresh),snapshot.offers);
const baseline=usableBaselines(snapshot.baseline,new Date(snapshot.capturedAt));
const offers=withEstimates({
  ...assembleOffers(stores,snapshot.offers,stale,baseline.filter(b=>stale.includes(b.chain_code))),
  nationalPrices:nationalMedians(baseline),
}, ingredients, stores);
mkdirSync("qa-output",{recursive:true});
const results=[];
const families = ["sandwich", "pancake", "banitsa"];
const appearances = Object.fromEntries(families.map(family => [family, 0]));
for (const [label,settings] of cases) {
  const p=prefs({...settings,storeIds:stores.map(s=>s.id)});
  const input={prefs:p,startDate:snapshot.date,stores,ingredients,offers};
  const budget=checkFeasibility(input);
  const allowed=new Set(budget.allowed.map(i=>i.id));
  const result=await generatePlan(input,new Map(),{menuId:"reported-family"});
  assert.equal(result.source,"library");
  assert.deepEqual(validatePlanSafety(result.plan,ingredients,allowed,p),[]);
  assert.equal(result.grocery.missing.length,0);
  assert.equal(result.grocery.late.length,0);
  assert.ok(result.grocery.total<=p.budgetEur);
  assert.ok(result.grocery.lines.every(l=>Number.isInteger(l.packs)&&l.cost>=0&&(!l.offer.validTo||l.offer.validTo>=l.shopOn)));
  const plan={
    recipes:result.plan.recipes.map(r=>storedRecipe(r,id=>ingredients.get(id)!.nameBg,householdPortions(p),ingredients)),
    days:result.plan.days.map(d=>({day:d.day,meals:d.meals.map(m=>({meal_type:m.mealType,recipe_id:m.recipeId}))})),
    notes:result.plan.notes,
  };
  const views=projectWeek(plan);
  assert.equal(views.length,p.days);
  const meals=views.flatMap(d=>d.meals);
  assert.equal(meals.length,p.days*p.mealsPerDay);
  for (const meal of meals) {
    const source=plan.recipes.find(r=>r.id===meal.recipeId);
    assert.ok(source && meal.title===source.name && meal.steps.length && meal.ingredients?.length);
    assert.equal(meal.culinaryReference,source.culinary_source_id ? sourceReference[source.culinary_source_id] : undefined);
  }
  const familySlots=Object.fromEntries(families.map(family => [family,meals.filter(m => m.recipeId?.startsWith("lib-bg-"+family+"-") && m.culinaryReference).length]));
  for (const family of families) appearances[family] += familySlots[family];
  const estimateCount=result.grocery.lines.filter(l=>l.priceSource==="baseline").length;
  results.push({profile:label,days:p.days,meals:meals.length,actualBasketEur:result.grocery.total,budgetEur:p.budgetEur,estimateCount,
    groceryLines:result.grocery.lines.length,familySlots,newRecipeSlots:meals.filter(m=>m.culinaryReference).length});
  if (label==="vegetarian") {
    const groceries=result.grocery.lines.map((l,i)=>({id:String(i+1),display_name:ingredients.get(l.ingredientId)!.nameBg,
      quantity_needed:l.quantityNeeded,unit:l.baseUnit,packs:l.packs,cost_eur:l.cost,checked:false,price_source:l.priceSource,category:ingredients.get(l.ingredientId)!.category}));
    writeFileSync("qa/recipe-screenshots/menu.json",JSON.stringify({plan,budget:p.budgetEur,total:result.grocery.total,groceries}));
  }
}
console.log("Verified recipe family appearances", appearances);
for (const family of families) assert.ok(appearances[family] > 0, "No verified appearance for "+family);
writeFileSync("qa-output/verification.json",JSON.stringify({sourceCommit:"81ac435f76ba9b823790a490db53d9cdb687f7dd",
  fixture:"Isolated households. Public catalog and current Kaufland Sofia–Mladost price snapshot, 2 Dec 2026.",
  capturedAt:snapshot.capturedAt,quoteCount:snapshot.offers.length,ingredientCount:snapshot.ingredients.length,appearances,results},null,2));
console.log(results);
