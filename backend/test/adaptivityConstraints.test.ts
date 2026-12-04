import { describe, expect, it } from "vitest";
import { prefs, offer } from "./fixtures.js";
import { catalog, catalogOffers } from "./catalog.js";
import { exclusionReason, validatePlanSafety } from "../src/domain/safety.js";
import { assembleOffers } from "../src/planner/data.js";
import { bookRecipe } from "../src/domain/bookRecipe.js";

describe("MENU-03 production input and final validation boundaries", () => {
  it.each(["bean curd", "soy cheese", "soybean curd", "соево сирене", "тофуто"])("checks opt-out in names and instructions: %s", (alias) => {
    const tofu = { ...catalog().get("tofu")!, id: "soy_curd", nameBg: alias, nameEn: alias };
    expect(exclusionReason(tofu, prefs({ allowTofu: false }))).toBeTruthy();
    const row = {
      id: "test",
      title: "Ориз",
      servings: 1,
      ingredients_json: [{ ingredient_id: "rice", quantity: 100, unit: "g" }],
      ingredients_text: "rice",
      instructions_text: "Add " + alias,
    };
    const result = bookRecipe(row, "dinner", "test", catalog(), prefs({ allowTofu: true }));
    if (!result.ok) throw Error("positive control");
    for (const allowTofu of [false, true]) {
      const plan = { recipes: [result.recipe], days: [], notes: [] };
      expect(validatePlanSafety(plan, catalog(), new Set(["rice"]), prefs({ allowTofu })).length > 0).toBe(
        !allowTofu,
      );
    }
    expect(
      bookRecipe(
        { ...row, ingredients_text: alias, instructions_text: "Cook" },
        "dinner",
        "test",
        catalog(),
        prefs(),
      ).ok,
    ).toBe(false);
  });
});
const stores = [{ id: "varna", chain: "kaufland", name: "Varna", city: "Varna" }];
const row = {
  store_id: "varna",
  chain_code: "kaufland",
  ingredient_id: "rice",
  product_id: "p",
  raw_name: "Rice",
  pack_size: 1,
  price_eur: 2,
  source: "kzp_open_data",
};
it.each([{ source: null }, { source: "unknown" }, { store_id: "sofia" }, { chain_code: "lidl" }])(
  "MENU-05 rejects an unsourced or unselected branch quote %o",
  (difference) => {
    expect(assembleOffers(stores, [{ ...row, ...difference }], [], []).byIngredient.size).toBe(0);
  },
);
it("MENU-05 lists a selected branch without prices even when its chain has another priced shop", () => {
  const other = { ...stores[0]!, id: "sofia", name: "Sofia" };
  expect(assembleOffers([...stores, other], [row], [], []).storesWithoutPrices).toEqual(["Sofia"]);
});

it("MENU-05 allocates an estimated staple to a selected branch that has usable quotes", async () => {
  const { withEstimates } = await import("../src/planner/data.js");
  const shops = [{ ...stores[0]!, id: "sofia", name: "Sofia" }, ...stores];
  const base = assembleOffers(shops, [row], [], []);
  const result = withEstimates(base, catalog(), shops);
  expect(result.byIngredient.get("black_pepper")?.[0]?.storeId).toBe("varna");
});

// Historical test observation (2026-12-04): Lidl Bulgaria, fresh eggs size M,
// https://www.lidl.bg/p/presni-yyta/p11468334 — 30 pieces per tray, EUR 4.79.
// No branch, sale validity or label clearance was established by this page.
it.each([
  [29, 1, 4.79],
  [30, 1, 4.79],
  [31, 2, 9.58],
])("MENU-04 rounds %i eggs on the published pack boundary", async (needed, packs, total) => {
  const { chooseOffer } = await import("../src/domain/grocery.js");
  const pack = offer({ ingredientId: "eggs", packSize: 30, price: 4.79, storeId: null, chain: "lidl" });
  const selected = chooseOffer(needed, [pack], true, "pc");
  expect(selected?.packs).toBe(packs);
  expect(selected!.packs * selected!.offer.price).toBe(total);
});

it("preserves explicitly estimated source rows and rejects a claimed shop quote with no SKU", () => {
  const set = assembleOffers(
    stores,
    [
      { ...row, product_id: null },
      { ...row, source: "baseline", price_eur: 3 },
    ],
    [],
    [],
  );
  expect(set.byIngredient.get("rice")?.map((o) => [o.price, o.source])).toEqual([[3, "baseline"]]);
});

it("does not claim the basket came from other shops when all shops lack quotes", async () => {
  const { priceNotes } = await import("../src/planner/generate.js");
  const notes = priceNotes(
    {
      prefs: prefs(),
      offers: { byIngredient: new Map(), staleChains: ["lidl"], storesWithoutPrices: ["QA Варна"] },
    },
    ["Ориз"],
  );
  expect(notes.join(" ")).toContain("QA Варна");
  expect(notes.join(" ")).not.toContain("само от другите");
  expect(notes.join(" ")).toContain("ориентировъчни");
});


it("blocks an unreviewed household pantry item without rejecting all store ingredients", async () => {
  const { checkFeasibility } = await import("../src/planner/generate.js");
  const ingredients = catalog();
  const input = { prefs: prefs({ allergies: ["milk"], pantry: ["rice"], days: 3 }),
    startDate: "2026-11-09", stores: [], ingredients, offers: { byIngredient: catalogOffers(), staleChains: [] } };
  const ids = checkFeasibility(input).allowed.map(ingredient => ingredient.id);
  expect(ids).not.toContain("rice");
  expect(ids).toContain("potatoes");
});
