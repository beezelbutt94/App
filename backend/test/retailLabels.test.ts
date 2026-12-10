import { describe, it, expect } from "vitest";
import { ALLERGEN_KEYWORDS } from "../src/domain/safety.js";
import { packLabelCovers, REVIEWED_PACK_LABELS, type PackLabel } from "../src/domain/retailLabels.js";
import type { Offer } from "../src/domain/types.js";
import { reviewedInventory, assertReviewedBasket } from "../src/planner/labelInventory.js";
import { generatePlan, finalList, savePlan } from "../src/planner/generate.js";
import { runBoardPlan } from "../src/board/controller.js";
import { buildGroceryList } from "../src/domain/grocery.js";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";
import type { PlanDraft } from "../src/domain/types.js";

const day = "2026-12-03", end = "2026-12-09", allergens = Object.keys(ALLERGEN_KEYWORDS);
const ingredientId = "rice";
const pack: Offer = { productId: "test-rice-sku", storeId: "store-1", chain: "lidl", name: "Synthetic test pack",
  ingredientId, packSize: 1, price: 2, promoPrice: null, soldByWeight: false, lowQuality: false, qualityScore: null,
  source: "kzp_open_data", validTo: end };
const evidence = (): PackLabel => ({ productId: pack.productId!, chain: pack.chain, packSize: pack.packSize, ingredientId,
  packName: pack.name, sourceUrl: "https://www.lidl.bg/synthetic-test-fixture", reviewedOn: day, expiresOn: "2026-12-31",
  allergens: Object.fromEntries(allergens.map(k => [k, { ingredient: "absent", traces: "ruled_out" }])) });
const inp = () => ({ prefs: prefs({ allergies: ["milk"], pantry: ["rice","salt"] }), startDate: day,
  stores: [{id:"store-1", chain:"lidl", name:"Selected", city:null}], ingredients: catalog(),
  offers: { byIngredient: new Map([[ingredientId,[pack,{...pack, productId:"other", price:0.1}]]]), staleChains:[] } });
const plan: PlanDraft = { recipes: [{ id:"r", name:"rice", mealType:"dinner", steps:["Cook."], prepMinutes:25,
  difficulty:"novice", cuisine:"bulgarian", kcalPerPortion:350, ingredients:[{ingredientId,quantityPerPortion:100,unit:"g"}] }],
  days:[{day:0, meals:[{mealType:"dinner",recipeId:"r"}]}], notes:[] };
describe("retail label evidence", () => {
  it("admits only an exact identity and a current review covering all 14 codes, including traces", () => {
    const r=evidence(), accept=(o=pack,rs: PackLabel[]=[r])=>packLabelCovers(o,["milk"],day,end,rs);
    expect(allergens).toHaveLength(14); expect(accept()).toBe(true);
    for(const o of [{...pack,productId:"other"},{...pack,storeId:null},{...pack,name:"reused product ID"},
      {...pack,ingredientId:"salt"},{...pack,packSize:0.5},{...pack,soldByWeight:true},{...pack,soldByWeight:undefined},
      {...pack,chain:"billa"},{...pack,source:"baseline" as const}]) expect(accept(o)).toBe(false);
    for(const alt of [{...r,reviewedOn:"2026-12-04"},{...r,reviewedOn:"2026-02-31"},{...r,expiresOn:"2026-12-08"},
      {...r,expiresOn:"2027-12-31"},{...r,sourceUrl:"https://www.lidl.bg.example.org/rice"},
      {...r,sourceUrl:"https://user@www.lidl.bg/pack"},{...r,allergens:{...r.allergens,milk:{ingredient:"present" as const,traces:"ruled_out" as const}}},
      {...r,allergens:{...r.allergens,milk:{ingredient:"absent" as const,traces:"possible" as const}}},
      {...r,allergens:{...r.allergens,fish:{ingredient:"absent" as const,traces:"unknown" as const}}}])
      expect(accept(pack,[alt])).toBe(false);
    const {celery:_,...incomplete}=r.allergens; expect(accept(pack,[{...r,allergens:incomplete}])).toBe(false);
    expect(accept(pack,[r,r])).toBe(false); expect(accept(pack,[])).toBe(false);
    expect(packLabelCovers(pack,["unknown-code"],day,end,[r])).toBe(false);
  });
  it("keeps the checked pack and removes estimates, imprecise pantry items, and expired quotes", () => {
    const input=inp();const reviewed=reviewedInventory(input,day,[evidence()]);
    expect(reviewed.offers.byIngredient.get("rice")).toEqual([pack]); expect([...reviewed.ingredients.keys()]).toEqual(["rice"]);
    expect(reviewed.prefs.pantry).toEqual([]); expect(input.prefs.pantry).toEqual(["rice","salt"]);
    for(const o of [{...pack,validTo:"2026-12-02"},{...pack,storeId:"not-selected"}]) {
      expect(()=>reviewedInventory({...input,offers:{byIngredient:new Map([["rice",[o]]]),staleChains:[]}},day,[evidence()])).toThrow();
    }
    const ordinary={...input,prefs:prefs()}; expect(reviewedInventory(ordinary)).toBe(ordinary);
  });
  it("checks final selected packs, checked-off pantry coverage, add-ons and little-ones before publishing", () => {
    const input=inp(); const g=buildGroceryList(plan,input.ingredients,new Map([["rice",[pack]]]),2,day,false);
    expect(()=>assertReviewedBasket(input,plan,g,day,[evidence()])).not.toThrow();
    expect(()=>assertReviewedBasket(input,plan,{...g,lines:[]},day,[evidence()])).toThrow();
    const forged={...g,lines:g.lines.map(l=>({...l,offer:{...l.offer,productId:"other"}}))};
    expect(()=>assertReviewedBasket(input,plan,forged,day,[evidence()])).toThrow();
    const alternate={...plan.recipes[0]!,ingredients:[{ingredientId:"salt",quantityPerPortion:1,unit:"g" as const}]};
    expect(()=>assertReviewedBasket(input,{...plan,recipes:[{...plan.recipes[0]!,addOns:[{diet:"vegan",portions:1,note:"",ingredients:alternate.ingredients}]}]},g,day,[evidence()])).toThrow();
    expect(()=>assertReviewedBasket(input,{...plan,little:[{stage:"toddler",fromMonths:12,children:1,days:plan.days,recipes:[alternate],notes:[]}]},g,day,[evidence()])).toThrow();
  });
  it("accepts a day-zero price for a later meal but blocks a forecast or expired quote on a second checkout", () => {
    const input=inp(), short={...pack, validTo:day};
    input.offers.byIngredient.set(ingredientId,[short]);
    const inventory=reviewedInventory(input,day,[evidence()]);
    const laterDinner={...plan,days:[{day:4,meals:plan.days[0]!.meals}]};
    const cart=buildGroceryList(laterDinner,input.ingredients,inventory.offers.byIngredient,2,day,false);
    expect(cart.lines[0]?.shopOn).toBe(day);
    expect(()=>assertReviewedBasket(inventory,laterDinner,cart,day,[evidence()])).not.toThrow();
    const laterTrip={...cart,lines:cart.lines.map(l=>({...l,shopOn:"2026-12-10"}))};
    const forecast={...cart,lines:cart.lines.map(l=>({...l,priceSource:"baseline" as const, offer:{...l.offer,source:"baseline" as const}}))};
    for (const bad of [laterTrip,forecast]) expect(()=>assertReviewedBasket(inventory,laterDinner,bad,day,[evidence()])).toThrow();
    const stale={...inventory,offers:{ ...inventory.offers, staleChains:["lidl"] }};
    expect(()=>assertReviewedBasket(stale,laterDinner,cart,day,[evidence()])).toThrow();
  });
  it("rejects the existing grocery engine’s projected baseline for a new pack on the next trip", () => {
    const input=inp();
    input.prefs.days=14;
    const short={ ...pack, ingredientId:"spinach", productId:"test-sealed-spinach", name:"Synthetic sealed spinach", packSize:0.2, validTo:day };
    const r={ ...evidence(), ingredientId:short.ingredientId, productId:short.productId, packName:short.name, packSize:short.packSize };
    input.offers.byIngredient=new Map([["spinach",[short]]]);
    const inventory=reviewedInventory(input,day,[r]);
    const family={ ...plan, recipes:[{...plan.recipes[0]!, ingredients:[{ingredientId:"spinach",quantityPerPortion:50,unit:"g" as const}]}],
      days:Array.from({length:14},(_,i)=>({day:i,meals:i===0||i===7?plan.days[0]!.meals:[]})) };
    const checkout=buildGroceryList(family,inventory.ingredients,inventory.offers.byIngredient,2,day,false);
    expect(checkout.lines.map(l=>[l.trip,l.shopOn,l.priceSource])).toEqual([[0,day,"kzp_open_data"],[1,"2026-12-10","baseline"]]);
    expect(()=>assertReviewedBasket(inventory,family,checkout,day,[r])).toThrow();
  });
  it("recognises the T MARKET online retailer but no arbitrary subdomain", () => {
    const offer={ ...pack, chain:"tmarket" };
    const r={ ...evidence(), chain:"tmarket", sourceUrl:"https://tmarketonline.bg/synthetic-test-fixture" };
    expect(packLabelCovers(offer,["milk"],day,end,[r])).toBe(true);
    expect(packLabelCovers(offer,["milk"],day,end,[{...r,sourceUrl:"https://checkout.tmarketonline.bg/example"}])).toBe(false);
  });
  it("fails closed on production generation, board, grocery selection and persistence without reviewed stock", async () => {
    expect(REVIEWED_PACK_LABELS).toHaveLength(0);
    const input=inp();const message={code:"unverified_product_labels"};
    await expect(generatePlan(input,new Map())).rejects.toMatchObject(message);
    await expect(runBoardPlan(input,new Map())).rejects.toMatchObject(message);
    expect(()=>finalList(plan,input)).toThrow(expect.objectContaining(message));
    const g=buildGroceryList(plan,input.ingredients,new Map([["rice",[pack]]]),2,day,false);
    await expect(savePlan("never","never",input,{plan,grocery:g,attempts:1,guidance:[],feasibility:{} as never})).rejects.toMatchObject(message);
  });
});

it("rejects a mismapped line at publication even for unrestricted households", () => {
  const input = { ...inp(), prefs: prefs() };
  const basket = buildGroceryList(plan, input.ingredients, new Map([["rice", [pack]]]), 2, day, false);
  const mixed = { ...pack, name: "K-Bio пюре зеленчуци,ориз,пиле 190г" };
  const lines = basket.lines.map(line => ({ ...line, offer: mixed }));
  expect(() => assertReviewedBasket(input, plan, { ...basket, lines }, day)).toThrow(/does not match/);
});
