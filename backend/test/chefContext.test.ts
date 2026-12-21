/** What the recipe model is told: the household's wishes and the allowed food with its nutrition. Never money or shops. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";
import type { Recipe } from "../src/domain/types.js";

const call = vi.hoisted(() => vi.fn());
vi.mock("../src/ai/client.js", () => ({ structuredCall: call }));

/** The two sentences that forbid money talk are the only place such words may appear in the instructions. */
const withoutTheBan = (system: string) => system
  .replace("never state or estimate\na price, a budget, a saving, a shop, a brand or a pack size", "")
  .replaceAll("Recipes only: never mention a price, a budget, a saving, a shop, a brand or a pack size.", "");
const MONEY = /EUR|€|лв\.|\bprices?\b|\bbudget|\bsaving|\bpromo|\bdiscount|\bcheap|\bsupermarket|\bloyalty|\bbrochure|\bpack size|\bcost/i;

beforeEach(() => call.mockReset());

describe("what the recipe model is told", () => {
  it("gets the food with its nutrition and the cooking rules, and nothing about money, shops or packs", async () => {
    const { draftMenu } = await import("../src/ai/agents.js");
    call.mockResolvedValue({ recipes: [], days: [], notes: [] });
    await draftMenu({ prefs: prefs({ days: 1, mealsPerDay: 1 }), portions: 2, ingredients: [catalog().get("rice")!],
      guidance: [], dailyKcalPerAdult: 2200, feedback: [] });
    const sent = call.mock.calls[0]![0] as { system: string; user: string };
    expect(sent.user).toContain("P 7g C 79g F 0.6g per 100g");
    expect(sent.user).toContain("Household: 2 adult(s), 0 child(ren); diet: omnivore.");
    expect(sent.system).toContain("400 g fruit");
    expect(sent.system).toContain("Aim for about 2200 kcal per adult per day");
    expect(sent.system).toContain("Recipes only: never mention a price, a budget, a saving, a shop, a brand or a pack size.");
    expect(sent.user).not.toMatch(MONEY);
    expect(withoutTheBan(sent.system)).not.toMatch(MONEY);
  });

  it("passes on what the household asked for: its goal, its style and the food it likes", async () => {
    const { draftMenu } = await import("../src/ai/agents.js");
    call.mockResolvedValue({ recipes: [], days: [], notes: [] });
    const c = catalog();
    await draftMenu({ prefs: prefs({ days: 1, mealsPerDay: 1, menuGoal: "lose_weight", menuStyle: "low_sugar", preferredIngredients: ["rice"] }),
      portions: 2, ingredients: [c.get("rice")!, c.get("potatoes")!], guidance: ["Зеленчуци на всяко хранене."],
      dailyKcalPerAdult: 1800, feedback: [], history: ["Домакинството отказа мусака като твърде трудна."] });
    const sent = call.mock.calls[0]![0] as { system: string; user: string };
    expect(sent.system).toContain("The household wants to lose weight");
    expect(sent.system).toContain("The household asked for less sugar");
    expect(sent.system).toContain("Aim for about 1800 kcal per adult per day");
    expect(sent.system).toContain("- Зеленчуци на всяко хранене.");
    expect(sent.system).toContain("- Домакинството отказа мусака като твърде трудна.");
    expect(sent.user).toMatch(/^rice \| .* \| HOUSEHOLD FAVORITE \|/m);
    expect(sent.user).not.toMatch(/^potatoes \| .* \| HOUSEHOLD FAVORITE \|/m);
    expect(withoutTheBan(sent.system)).not.toMatch(MONEY);
  });

  it("drops the model's tips that name the household's allergens before they reach the menu", async () => {
    const { draftMenu } = await import("../src/ai/agents.js");
    call.mockResolvedValue({ recipes: [], days: [], notes: ["За Никулден опитайте печен шаран.", "Сварете ориза наведнъж за два дни."] });
    const draft = await draftMenu({ prefs: prefs({ days: 1, mealsPerDay: 1, allergies: ["fish"] }), portions: 2,
      ingredients: [catalog().get("rice")!], guidance: [], dailyKcalPerAdult: 2200, feedback: [] });
    expect(draft.notes).toEqual(["Сварете ориза наведнъж за два дни."]);
  });
});

describe("what the recipe model is told when one meal is swapped", () => {
  const rejected: Recipe = { id: "r1", name: "Мусака", mealType: "dinner", prepMinutes: 90, kcalPerPortion: 600, difficulty: "test_of_skill",
    cuisine: "bulgarian", steps: ["Изпечете."], ingredients: [{ ingredientId: "potatoes", quantityPerPortion: 300, unit: "g" }] };
  const answer = { name: "Ориз със зеленчуци", ingredients: [{ ingredient_id: "rice", quantity_per_portion: 90, unit: "g" }],
    steps: ["Сварете ориза."], prep_minutes: 20, kcal_per_portion: 320, difficulty: "novice", cuisine: "bulgarian" };

  it("reads the published app's old price reason as a plain request for another dish", async () => {
    const { draftReplacement } = await import("../src/ai/agents.js");
    call.mockResolvedValue(answer);
    const c = catalog();
    const recipe = await draftReplacement({ prefs: prefs(), portions: 2, ingredients: [c.get("rice")!, c.get("potatoes")!],
      mealType: "dinner", day: 2, reason: "too_expensive", rejected, otherMeals: ["Таратор"], turnedDown: ["Гювеч"], feedback: [] });
    const sent = call.mock.calls[0]![0] as { system: string; user: string };
    expect(sent.system).toContain("because they want something else. Make a different dish.");
    expect(sent.system).toContain("Already turned down for this meal: Гювеч");
    expect(sent.system).toContain("Other meals this week: Таратор");
    expect(sent.user).not.toMatch(MONEY);
    expect(withoutTheBan(sent.system)).not.toMatch(MONEY);
    expect(recipe).toMatchObject({ name: "Ориз със зеленчуци", mealType: "dinner", difficulty: "novice" });
  });

  it("asks for an easier dish when the old one was too difficult", async () => {
    const { draftReplacement } = await import("../src/ai/agents.js");
    call.mockResolvedValue(answer);
    await draftReplacement({ prefs: prefs(), portions: 2, ingredients: [catalog().get("rice")!], mealType: "dinner", day: 0,
      reason: "too_difficult", rejected, otherMeals: [], feedback: ["rice would spoil by 2026-12-08"] });
    const sent = call.mock.calls[0]![0] as { system: string; user: string };
    expect(sent.system).toContain("The new meal MUST be an easier difficulty tier");
    expect(sent.user).toContain("- rice would spoil by 2026-12-08");
  });
});
