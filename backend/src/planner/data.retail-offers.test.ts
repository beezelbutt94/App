import { describe, expect, it } from "vitest";
import { assembleOffers, staleChainsOf, type OfferRow } from "./data.js";

const offer = (ingredient: string, name: string, product = "control"): OfferRow => ({
  ingredient_id: ingredient, product_id: product, raw_name: name, pack_size: 0.2,
  price_eur: 1.89, store_id: "store-1", chain_code: "billa", is_low_quality: false,
  source: "scrape",
});
const cases = [
  ["carrots", "BIO пюре HIPP морков, картоф, дива сьомга 190гр", "791147a0-a031-429a-a9a5-ccb3ac252093"],
  ["pasta", "Plasmon Пюре зел,паста,риба тон200гр,7м+", "810f4dd9-9011-4e88-85d4-e9bd29723efb"],
  ["pasta", "пюре Plasmon бебешка паста с риба тон и зеленчуци 7+м 200гр", "a7869966-754a-4c1c-a19e-e101a1b2bee9"],
  ["pasta", "ПЮРЕ PLASMON ПАСТА, РИБА ТОН И ЗЕЛЕНЧУЦИ 200 ГР 7+ МЕС", "bf6608b2-0add-46a3-aa22-f2b1ad53dae4"],
  ["pasta", "PLASMON ПЮРЕ ПАСТА С РИБА ТОН И ЗЕЛ 200Г", "45ba7826-7e55-4998-beab-81fe14c321f8"],
] as const;

describe("misclassified fish purées in the shared retail offer path", () => {
  it.each(cases)("rejects live %s catalogue row %s, even at a valid price", (ingredient, name, id) => {
    const row = offer(ingredient, name, id);
    expect(assembleOffers([], [row], [], []).byIngredient.has(ingredient)).toBe(false);
    expect(staleChainsOf(["billa"], [true], [row])).toEqual(["billa"]);
  });

  it.each(cases)("rejects a re-imported %s catalogue row %s", (ingredient, name) => {
    expect(assembleOffers([], [offer(ingredient, name)], [], []).byIngredient.has(ingredient)).toBe(false);
  });

  it("quarantines known IDs even if a retailer shortens the description", () => {
    const row = offer("carrots", "Моркови", cases[0][2]);
    expect(assembleOffers([], [row], [], []).byIngredient.size).toBe(0);
  });

  it("preserves plain carrots, ordinary pasta and correctly classified fish", () => {
    const rows = [
      offer("carrots", "Моркови", "plain-carrots"),
      offer("pasta", "Паста пене", "plain-pasta"),
      offer("salmon", "Филе от сьомга", "fish"),
    ];
    const result = assembleOffers([], rows, [], []).byIngredient;
    expect([...result.values()].flat().map(x => x.productId)).toEqual(["plain-carrots", "plain-pasta", "fish"]);
    expect(staleChainsOf(["billa"], [true], rows)).toEqual([]);
  });

  it("does not let a rejected price suppress an explicitly estimated fallback", () => {
    const row = offer("carrots", cases[0][1]);
    const baseline = [{ ingredient_id: "carrots", chain_code: "billa", avg_price_per_unit: 2 }];
    const result = assembleOffers([], [row], ["billa"], baseline);
    expect(result.byIngredient.get("carrots")).toEqual([expect.objectContaining({ source: "baseline", productId: null })]);
  });
});
