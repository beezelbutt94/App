import { describe, expect, it } from "vitest";
import { ALLERGEN_KEYWORDS, exclusionReason, findAllergenWords, modelNotes, validatePlanSafety } from "../src/domain/safety.js";
import allergenNames from "./allergenNames.json" with { type: "json" };
import type { PlanDraft } from "../src/domain/types.js";
import { ING, ingredients, prefs } from "./fixtures.js";

const plan = (ids: string[], steps = ["Сварете."]): PlanDraft => ({
  recipes: [{ id: "r1", name: "Ястие", mealType: "dinner", prepMinutes: 20, kcalPerPortion: 500, difficulty: "moderate" as const, cuisine: "bulgarian" as const, steps,
    ingredients: ids.map((id) => ({ ingredientId: id, quantityPerPortion: 100, unit: ING[id]?.baseUnit === "pc" ? "pc" : "g" })) }],
  days: [{ day: 0, meals: [{ mealType: "dinner", recipeId: "r1" }] }],
  notes: [],
});

describe("allergy safety net", () => {
  const all = ingredients();
  const allowed = new Set(all.keys());

  it("rejects a recipe containing a declared allergen even if the AI allowed it", () => {
    const v = validatePlanSafety(plan(["white_cheese", "potatoes"]), all, allowed, prefs({ allergies: ["milk"] }));
    expect(v.some((x) => x.kind === "allergen" && x.detail.includes("white_cheese"))).toBe(true);
  });

  it("rejects allergens that only appear in the recipe text", () => {
    const v = validatePlanSafety(plan(["potatoes"], ["Поръсете с настъргано сирене."]), all, allowed, prefs({ allergies: ["milk"] }));
    expect(v.map((x) => x.kind)).toContain("allergen_text");
  });

  it("rejects ingredients outside the allowed list", () => {
    const v = validatePlanSafety(plan(["potatoes"]), all, new Set(["rice"]), prefs());
    expect(v[0]?.kind).toBe("unknown_ingredient");
  });

  it("treats a gluten-free diet as a gluten allergy", () => {
    const v = validatePlanSafety(plan(["flour"]), all, allowed, prefs({ diet: "gluten_free" }));
    expect(v.some((x) => x.detail.includes("flour"))).toBe(true);
  });

  it("passes a clean plan", () => {
    expect(validatePlanSafety(plan(["potatoes", "rice"]), all, allowed, prefs({ allergies: ["milk", "eggs"] }))).toEqual([]);
  });

  it("matches keywords at word starts only", () => {
    expect(findAllergenWords("Пилешки крака с ориз", ["crustaceans"])).toEqual([]);
    expect(findAllergenWords("Салата с раци", ["crustaceans"])).toHaveLength(1);
    expect(findAllergenWords("Spaghetti with BUTTER", ["milk", "gluten"]).map((h) => h.allergen).sort()).toEqual(["gluten", "milk"]);
  });

  it("knows the common Bulgarian and English words for nuts, fish, gluten and dairy foods", () => {
    const found = (text: string, allergen: string) => findAllergenWords(text, [allergen]).length > 0;
    for (const text of ["Поръсете с ядки по желание", "Шепа печени ядки", "Sprinkle with mixed nuts", "A handful of nuts"])
      expect(found(text, "nuts"), text).toBe(true);
    for (const text of ["Печен шаран с лимон", "Пъстърва на скара", "Треска на фурна", "Baked carp", "Grilled trout", "Cod with lemon"])
      expect(found(text, "fish"), text).toBe(true);
    for (const text of ["Козунак за закуска", "Тутманик", "Погача с масло"]) expect(found(text, "gluten"), text).toBe(true);
    for (const text of ["Айрян към обяда", "Чаша кефир", "A glass of kefir"]) expect(found(text, "milk"), text).toBe(true);
  });

  it("reads breaded foods and breakfast cereals as gluten", () => {
    for (const name of ["Панирано пилешко филе 500г", "Кашкавал пане 400г", "Хрупкави мюсли с мед", "Корнфлейкс с мед 375г",
      "Гранола с плодове", "Breaded chicken", "Muesli bar"]) {
      expect(findAllergenWords(name, ["gluten"]).length, name).toBeGreaterThan(0);
    }
    expect(findAllergenWords("Панелна чиния", ["gluten"])).toEqual([]);
  });

  it("reads plural nut names as nuts", () => {
    for (const name of ["Мед с лешници 250г", "Шам фъстъци печени", "Орехи 200г", "Бадеми сурови"]) {
      expect(findAllergenWords(name, ["nuts"]).length, name).toBeGreaterThan(0);
    }
  });

  it("does not read oat flakes, spreads or codes as nuts or fish", () => {
    for (const text of ["Овесени ядки с мляко", "Смелете овесените ядки", "Филии с разядка от извара"])
      expect(findAllergenWords(text, ["nuts"]), text).toEqual([]);
    expect(findAllergenWords("Овесени ядки с мляко", ["gluten"]).length).toBeGreaterThan(0);
    expect(findAllergenWords("Enter the code on the pack", ["fish"])).toEqual([]);
    expect(findAllergenWords("Nutrition is estimated", ["nuts"])).toEqual([]);
  });
});

describe("allergen words in retailer spelling", () => {
  const found = (text: string, allergen: string) => findAllergenWords(text, [allergen]).length > 0;

  it("reads Latin look-alike letters inside a Cyrillic word, and a brand glued to the word", () => {
    // Retail feeds mix alphabets: Latin o, p, e, x, c, a look like Cyrillic letters.
    expect(found("Пълнозърнест хляб с opexи 500г", "nuts")).toBe(true);
    expect(found("Бял хляб със cуcaм 400г", "sesame")).toBe(true);
    expect(found("Пилешко филе пaнирaно 500г", "gluten")).toBe(true);
    expect(found("BillaОрехи 200г", "nuts")).toBe(true);
    // A word with no Cyrillic letter stays as written: English keywords still match, in either case.
    expect(found("Сос/CHEESE 200г", "milk")).toBe(true);
    expect(found("Mozzarella 125g", "milk")).toBe(true);
    expect(found("Enter the code on the pack", "fish")).toBe(false);
  });

  it("knows the other common forms of the same Bulgarian word", () => {
    const forms: [string, string][] = [
      ["Млечен шоколад 100г", "milk"], ["Пилешко филе в сметанов сос 500г", "milk"], ["Сервирайте с млечен сос", "milk"],
      ["Яйчен меланж", "eggs"], ["намажете с яйчен жълтък", "eggs"], ["Свинска кайма с яйчен белтък 500г", "eggs"],
      ["Вафла с фъстъчен крем", "peanuts"], ["фъстъчена паста", "peanuts"],
      ["Рибен бульон", "fish"], ["Рибена чорба", "fish"],
      ["хлебчета за бургери", "gluten"], ["поръсете с хлебни трохи", "gluten"], ["Тестени изделия", "gluten"],
      ["Пилешки бутчета в горчичен сос 600г", "mustard"],
    ];
    for (const [text, allergen] of forms) expect(found(text, allergen), `${text} -> ${allergen}`).toBe(true);
  });

  it("does not read a food's ordinary name as an allergen it does not contain", () => {
    // Tomato paste is not pasta, bread yeast and baking soda are not bread.
    expect(found("Доматена паста 200г", "gluten")).toBe(false);
    expect(found("Суха мая за хляб 7г", "gluten")).toBe(false);
    expect(found("Хлебна сода 80г", "gluten")).toBe(false);
    // What surrounds the name is still read.
    expect(found("Спагети с доматена паста", "gluten")).toBe(true);
    expect(found("Доматена паста с пармезан", "milk")).toBe(true);
  });

  // The scraper files products under ingredients with its own copy of these rules; scrapers/tests/test_allergens.py
  // reads the same names and must find the same allergens.
  it.each(allergenNames)("reads $name exactly as the scraper does", ({ name, allergens }) => {
    const read = new Set(findAllergenWords(name, Object.keys(ALLERGEN_KEYWORDS)).map((hit) => hit.allergen));
    expect([...read].sort()).toEqual([...allergens].sort());
  });
});

describe("tips written by the model", () => {
  it("are dropped when they mention a household allergen or an excluded food, and kept otherwise", () => {
    const tips = ["За Никулден опитайте печен шаран.", "Поръсете салатата с ядки.", "Сгответе боба наведнъж за два дни.",
      "Добавете гъби към яхнията."];
    expect(modelNotes(tips, prefs({ allergies: ["fish", "nuts"], excludedIngredients: ["гъби"] }))).toEqual(["Сгответе боба наведнъж за два дни."]);
    expect(modelNotes(tips, prefs())).toEqual(tips);
  });

  it("drop a gluten-free household's bread tips and keep at most five short tips", () => {
    expect(modelNotes(["Хлябът от вчера става за попара."], prefs({ diet: "gluten_free" }))).toEqual([]);
    const many = Array.from({ length: 8 }, (_, i) => `Съвет ${i + 1}.`);
    expect(modelNotes(many, prefs())).toEqual(many.slice(0, 5));
    expect(modelNotes(["", "   ", "x".repeat(600)], prefs())).toEqual([]);
  });
});

describe("diet and child-safety exclusions", () => {
  it("applies diets", () => {
    expect(exclusionReason(ING.chicken_breast!, prefs({ diet: "vegetarian" }))).toBe("diet:vegetarian");
    expect(exclusionReason(ING.eggs!, prefs({ diet: "vegan" }))).toBe("diet:vegan");
    expect(exclusionReason(ING.honey!, prefs({ diet: "vegan" }))).toBe("diet:vegan");
    expect(exclusionReason(ING.pork_mince!, prefs({ diet: "halal" }))).toBe("diet:halal");
    expect(exclusionReason(ING.chicken_breast!, prefs({ diet: "halal" }))).toBeNull();
  });

  it("excludes honey for babies and respects dislikes", () => {
    expect(exclusionReason(ING.honey!, prefs({ children: 1, childrenAges: [0] }))).toBe("child_safety:honey_under_1");
    expect(exclusionReason(ING.potatoes!, prefs({ excludedIngredients: ["картоф"] }))).toBe("excluded_by_user");
  });
});

describe("default Bulgarian omnivore dishes do not include tofu", () => {
  const tofu = { ...ING.potatoes!, id: "tofu", nameBg: "Тофу", nameEn: "Tofu" };
  it("excludes tofu by default for omnivore households while keeping it available in vegan menus", () => {
    expect(exclusionReason(tofu, prefs({ diet: "omnivore" }))).toBe("excluded_by_default");
    expect(exclusionReason(tofu, prefs({ diet: "vegan" }))).toBeNull();
    expect(exclusionReason(tofu, prefs({ diet: "vegetarian" }))).toBeNull();
  });
  it("honors explicit tofu exclusion in vegan preferences", () => {
    expect(exclusionReason(tofu, prefs({ diet: "vegan", excludedIngredients: ["тофу"] }))).toBe("excluded_by_user");
  });
});
