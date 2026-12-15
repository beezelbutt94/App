import { describe, expect, it, vi } from "vitest";
import { catalog } from "./catalog.js";
import { offer, prefs } from "./fixtures.js";
import { bestUnitPrices } from "../src/domain/grocery.js";

const call = vi.hoisted(() => vi.fn());
vi.mock("../src/ai/client.js", () => ({ structuredCall: call }));

describe("the recipe model receives real financial and nutrition context", () => {
  it("includes full pack prices, known macros and reserve guidance without treating card-only prices as guaranteed", async () => {
    const { draftMenu } = await import("../src/ai/agents.js");
    const ingredients = catalog();
    const offers = new Map([["rice", [
      offer({ ingredientId: "rice", packSize: 0.5, price: 2, loyaltyPrice: 0.4 }),
      offer({ ingredientId: "rice", packSize: 10, price: 10 }),
      offer({ ingredientId: "rice", packSize: 0, price: 1 }),
    ]]]);
    call.mockResolvedValue({ recipes: [], days: [], notes: [] });
    await draftMenu({ prefs: prefs({ days: 1, mealsPerDay: 1 }), portions: 2,
      ingredients: [ingredients.get("rice")!], prices: bestUnitPrices(offers, true),
      guidance: [], dailyKcalPerAdult: 2200, feedback: [], offersByIngredient: offers });
    const sent = call.mock.calls[0]![0];
    expect(sent.user).toContain("0.5 kg @ 2.00 EUR");
    expect(sent.user).toContain("10 kg @ 10.00 EUR");
    expect(sent.user).not.toContain("0.40 EUR");
    expect(sent.user).toContain("P 7g C 79g F 0.6g per 100g");
    expect(sent.system).toContain("10% of budget");
    expect(sent.system).toContain("400 g fruit");
    expect(sent.system).toContain("never subtract their value from checkout spend");
  });

  it("drops the model's tips that name the household's allergens before they reach the menu", async () => {
    const { draftMenu } = await import("../src/ai/agents.js");
    const ingredients = catalog();
    const offers = new Map([["rice", [offer({ ingredientId: "rice", packSize: 1, price: 2 })]]]);
    call.mockResolvedValue({ recipes: [], days: [], notes: ["За Никулден опитайте печен шаран.", "Сварете ориза наведнъж за два дни."] });
    const draft = await draftMenu({ prefs: prefs({ days: 1, mealsPerDay: 1, allergies: ["fish"] }), portions: 2,
      ingredients: [ingredients.get("rice")!], prices: bestUnitPrices(offers, true),
      guidance: [], dailyKcalPerAdult: 2200, feedback: [], offersByIngredient: offers });
    expect(draft.notes).toEqual(["Сварете ориза наведнъж за два дни."]);
  });
});
