import { describe, expect, it } from "vitest";
import { parseIngredientLine, parseIngredients, type CatalogItem } from "../lib/recipeParse";
import { blockedAddress, extractRecipe } from "../lib/recipeImport";
import { projectWeek } from "../lib/mealPlanView";

const CATALOG: CatalogItem[] = [
  { id: "chicken_breast", name_bg: "Пилешко филе", name_en: "Chicken breast fillet", base_unit: "kg", aliases: ["пилешки гърди"] },
  { id: "chicken_whole", name_bg: "Цяло пиле", name_en: "Whole chicken", base_unit: "kg", aliases: ["пиле"] },
  { id: "rice", name_bg: "Ориз", name_en: "Rice", base_unit: "kg", aliases: [] },
  { id: "eggs", name_bg: "Яйца", name_en: "Eggs", base_unit: "pc", aliases: ["яйце"] },
  { id: "milk", name_bg: "Прясно мляко", name_en: "Milk", base_unit: "l", aliases: ["мляко"] },
  { id: "salt", name_bg: "Сол", name_en: "Salt", base_unit: "kg", aliases: [] },
  { id: "onions", name_bg: "Лук", name_en: "Onions", base_unit: "kg", aliases: ["кромид"] },
];
const line = (raw: string) => parseIngredientLine(raw, CATALOG);

describe("reading ingredient lines", () => {
  it("maps amounts to the catalogue's units", () => {
    expect(line("500 г пилешко филе")).toMatchObject({ status: "mapped", item: { ingredient_id: "chicken_breast", quantity: 500, unit: "g" } });
    expect(line("1,5 кг ориз")).toMatchObject({ status: "mapped", item: { ingredient_id: "rice", quantity: 1500, unit: "g" } });
    expect(line("- 3 бр. яйца")).toMatchObject({ status: "mapped", item: { ingredient_id: "eggs", quantity: 3, unit: "pc" } });
    expect(line("2 яйца")).toMatchObject({ status: "mapped", item: { ingredient_id: "eggs", quantity: 2, unit: "pc" } });
    expect(line("0.5 л прясно мляко")).toMatchObject({ status: "mapped", item: { ingredient_id: "milk", quantity: 500, unit: "ml" } });
    expect(line("½ кг кромид")).toMatchObject({ status: "mapped", item: { ingredient_id: "onions", quantity: 500, unit: "g" } });
  });

  it("prefers the most specific name", () => {
    expect(line("400 г пилешко филе")).toMatchObject({ item: { ingredient_id: "chicken_breast" } });
    expect(line("1 кг пиле")).toMatchObject({ item: { ingredient_id: "chicken_whole" } });
  });

  it("skips seasoning and water without an amount", () => {
    expect(line("сол на вкус").status).toBe("skipped");
    expect(line("черен пипер").status).toBe("skipped");
    expect(line("вода").status).toBe("skipped");
  });

  it("refuses what it cannot be sure of instead of guessing", () => {
    expect(line("2 бр. лук")).toMatchObject({ status: "unmapped" }); // pieces of a weighed food
    expect(line("1 ч.ч. ориз")).toMatchObject({ status: "unmapped" }); // cups are not a catalogue unit
    expect(line("200 г фъстъчено масло")).toMatchObject({ status: "unmapped", reason: "продуктът не е в каталога" });
    expect(line("пилешко филе")).toMatchObject({ status: "unmapped" }); // no amount
    expect(line("50 кг ориз")).toMatchObject({ status: "unmapped", reason: "нереалистично количество" });
    expect(line("200 мл ориз")).toMatchObject({ status: "unmapped" });
  });

  it("makes a recipe usable only when every line is understood, adding up repeats", () => {
    const ok = parseIngredients("300 г ориз\n200 г ориз\n2 яйца\nсол", CATALOG);
    expect(ok.ingredients).toEqual([{ ingredient_id: "rice", quantity: 500, unit: "g" }, { ingredient_id: "eggs", quantity: 2, unit: "pc" }]);
    expect(parseIngredients("300 г ориз\n1 ч.ч. брашно", CATALOG).ingredients).toBeNull();
    expect(parseIngredients("", CATALOG).ingredients).toBeNull();
    expect(parseIngredients("сол\nвода", CATALOG).ingredients).toBeNull();
  });
});

describe("reading a recipe from a link", () => {
  const page = (ld: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>x</body></html>`;

  it("reads schema.org Recipe JSON-LD, also inside @graph, and strips markup", () => {
    const recipe = extractRecipe(page({ "@context": "https://schema.org", "@graph": [{ "@type": "WebPage" }, {
      "@type": ["Recipe"], name: "Мусака <b>класическа</b>", recipeYield: "6 порции",
      recipeIngredient: ["500 г кайма", "1 кг картофи", "<b>3</b> яйца"],
      recipeInstructions: [{ "@type": "HowToSection", itemListElement: [{ "@type": "HowToStep", text: "Запържете каймата." }] }, "Печете 40 минути."],
    }] }), "https://example.org/musaka");
    expect(recipe).toEqual({ title: "Мусака класическа", servings: 6, ingredients: ["500 г кайма", "1 кг картофи", "3 яйца"],
      steps: ["Запържете каймата.", "Печете 40 минути."], source_url: "https://example.org/musaka" });
  });

  it("ignores pages without a usable recipe and broken JSON", () => {
    expect(extractRecipe("<html><body>Само текст</body></html>", "https://example.org")).toBeNull();
    expect(extractRecipe('<script type="application/ld+json">{not json</script>', "https://example.org")).toBeNull();
    expect(extractRecipe(page({ "@type": "Recipe", name: "Без съставки" }), "https://example.org")).toBeNull();
    expect(extractRecipe(page({ "@type": "Recipe", name: "Нечетен", recipeYield: "100", recipeIngredient: ["1 яйце"] }), "https://example.org")?.servings).toBeNull();
  });

  it("reads hostile pages in linear time (no catastrophic regex backtracking)", () => {
    const timed = (html: string) => { const t = performance.now(); extractRecipe(html, "https://example.org"); return performance.now() - t; };
    // An opening tag that never closes, repeated: the old block regex took tens of seconds on a few hundred KB.
    expect(timed("<script ".repeat(400_000))).toBeLessThan(1500);
    // Tag stripping on a long run of "<" inside a valid recipe.
    const lts = "<".repeat(400_000);
    expect(timed(page({ "@type": "Recipe", name: lts, recipeIngredient: [lts, "1 яйце"] }))).toBeLessThan(1500);
  });

  it("still finds a recipe after other scripts and in a block with extra attributes", () => {
    const html = `<script>var a = "<script type='application/ld+json'>";</script>` +
      `<script id="x" type = "application/ld+json" nonce="n">${JSON.stringify({ "@type": "Recipe", name: "Боб чорба", recipeIngredient: ["300 г боб"] })}</script>`;
    expect(extractRecipe(html, "https://example.org")?.title).toBe("Боб чорба");
  });

  it("reads a page whose text changes length when lower-cased (a Turkish İ before the recipe block)", () => {
    const ld = { "@type": "Recipe", name: "İrmik helvası", recipeIngredient: ["250 g irmik", "1 su bardağı şeker"] };
    const html = `<html><head><title>İrmik Helvası · İçindekiler</title>` +
      `<SCRIPT TYPE="application/ld+json">${JSON.stringify(ld)}</SCRIPT></head><body>İyi günler</body></html>`;
    expect(extractRecipe(html, "https://example.org/irmik")).toMatchObject({ title: "İrmik helvası", ingredients: ["250 g irmik", "1 su bardağı şeker"] });
  });

  it("never lets the server call private or local addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
      "224.0.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) expect(blockedAddress(ip), ip).toBe(true);
    for (const ip of ["93.184.216.34", "1.1.1.1", "172.32.0.1", "2606:4700::1111"]) expect(blockedAddress(ip), ip).toBe(false);
  });
});

describe("menu meals carry their recipe id for swapping and saving", () => {
  it("only for meals whose recipe exists and has a safe id", () => {
    const week = projectWeek({ recipes: [{ id: "lib-musaka", name: "Мусака" }, { id: "bad id<", name: "X" }],
      days: [{ day: 0, meals: [{ meal_type: "dinner", recipe_id: "lib-musaka" }, { meal_type: "lunch", recipe_id: "missing" }, { meal_type: "snack", recipe_id: "bad id<" }] }] });
    expect(week[0]!.meals.map((m) => m.recipeId)).toEqual(["lib-musaka", undefined, undefined]);
  });
});
