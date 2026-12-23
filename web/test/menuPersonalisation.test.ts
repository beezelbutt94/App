import { describe, expect, it } from "vitest";
import { CHILD_FOODS, childStage, goals, styles, validatePreferences } from "../lib/onboarding";

const base = {
  diet: "omnivore", timeframe_days: 7, household_adults: 2, household_children: 0, children_ages: [] as number[],
  allergies: [] as string[], excluded_ingredients: [] as string[], meals_per_day: 3,
};
const save = (change: Record<string, unknown>) => validatePreferences({ ...base, ...change }, ["milk"]);

describe("menu goal, style and tofu", () => {
  it("defaults to a balanced menu without tofu for clients that send nothing new", () => {
    expect(save({})).toMatchObject({ menu_goal: "balanced", menu_style: "balanced", allow_tofu: false, children_months: [], child_dislikes: [] });
  });

  it("accepts every offered goal and style and nothing else", () => {
    for (const goal of Object.keys(goals)) expect(save({ menu_goal: goal }).menu_goal).toBe(goal);
    for (const style of Object.keys(styles)) expect(save({ menu_style: style }).menu_style).toBe(style);
    expect(() => save({ menu_goal: "bulk" })).toThrow();
    expect(() => save({ menu_style: "detox" })).toThrow();
    expect(() => save({ menu_goal: 3 })).toThrow();
    expect(save({ allow_tofu: true }).allow_tofu).toBe(true);
    expect(() => save({ allow_tofu: "yes" })).toThrow();
  });
});

describe("children by age", () => {
  it("decides how a child eats exactly like the planner does", () => {
    expect(childStage(0, 5)).toBe("milk_only");
    expect(childStage(0, 6)).toBe("baby");
    expect(childStage(0)).toBe("milk_only");
    expect(childStage(1, 0)).toBe("toddler");
    expect(childStage(2, 11)).toBe("toddler");
    expect(childStage(3, 0)).toBe("child");
  });

  it("requires the months of a baby instead of guessing them", () => {
    expect(() => save({ household_children: 1, children_ages: [0] })).toThrow("месеците");
    expect(() => save({ household_children: 1, children_ages: [0], children_months: [12] })).toThrow();
    expect(() => save({ household_children: 1, children_ages: [0], children_months: [3, 4] })).toThrow();
    expect(save({ household_children: 1, children_ages: [0], children_months: [3] }).children_months).toEqual([3]);
  });

  it("stores months only for children under one", () => {
    const saved = save({ household_children: 3, children_ages: [0, 2, 8], children_months: [9, 7, 5], child_menu_notice: true });
    expect(saved.children_months).toEqual([9, 0, 0]);
  });

  it("asks the adult to read the notice before a baby or toddler menu is saved", () => {
    expect(() => save({ household_children: 1, children_ages: [0], children_months: [8] })).toThrow("бележката");
    expect(() => save({ household_children: 1, children_ages: [2] })).toThrow("бележката");
    expect(save({ household_children: 1, children_ages: [2], child_menu_notice: true }).children_ages).toEqual([2]);
    // Milk-only babies and children from three need no notice: nothing separate is planned for them.
    expect(save({ household_children: 2, children_ages: [0, 6], children_months: [2, 0] }).household_children).toBe(2);
  });

  it("keeps the children's checklist to known foods and to households with a child of three or older", () => {
    const hake = { household_children: 1, children_ages: [5], child_dislikes: ["hake", "mushrooms", "hake"] };
    expect(save(hake).child_dislikes).toEqual(["hake", "mushrooms"]);
    expect(() => save({ ...hake, child_dislikes: ["onions"] })).toThrow();
    expect(() => save({ ...hake, child_dislikes: ["x'; drop table"] })).toThrow();
    expect(save({ household_children: 1, children_ages: [1], child_menu_notice: true, child_dislikes: ["hake"] }).child_dislikes).toEqual([]);
    expect(save({ child_dislikes: ["hake"] }).child_dislikes).toEqual([]);
  });

  it("offers a checklist without duplicate foods", () => {
    const ids = CHILD_FOODS.flatMap((f) => f.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(CHILD_FOODS.map((f) => f.key)).size).toBe(CHILD_FOODS.length);
  });
});

import { planNotes, projectLittleOnes } from "../lib/mealPlanView";

describe("showing the children's menu and the planner's notes", () => {
  const recipe = { id: "baby-carrot-potato", name: "Пюре от морков и картоф (бебе)", meal_type: "lunch", prep_minutes: 25, steps: ["Сварете.", "Пасирайте."],
    ingredients: [{ ingredient_id: "carrots", name: "Моркови", quantity_household: 120, unit: "g" }] };
  const menu = { stage: "baby", children: 2, from_months: 7, notes: ["Бебешкото меню е ориентировъчно."], recipes: [recipe],
    days: [{ day: 0, meals: [{ meal_type: "lunch", recipe_id: "baby-carrot-potato" }] }] };

  it("projects the stored baby menu with quantities for those children", () => {
    const [view] = projectLittleOnes({ recipes: [], days: [], little_ones: [menu] });
    expect(view).toMatchObject({ stage: "baby", children: 2, notes: ["Бебешкото меню е ориентировъчно."] });
    expect(view!.days[0]!.meals[0]).toMatchObject({ kind: "lunch", title: "Пюре от морков и картоф (бебе)", minutes: 25 });
    expect(view!.days[0]!.meals[0]!.ingredients).toEqual([{ name: "Моркови", amount: "120 г", approximate: false }]);
  });

  it("ignores malformed or unknown groups instead of rendering them", () => {
    expect(projectLittleOnes({ recipes: [], days: [] })).toEqual([]);
    expect(projectLittleOnes({ little_ones: "x" })).toEqual([]);
    expect(projectLittleOnes({ little_ones: [{ ...menu, stage: "adult" }, { ...menu, children: 0 }, { ...menu, days: "x" }, null] })).toEqual([]);
  });

  it("lists each planner note once and drops non-text", () => {
    expect(planNotes({ notes: ["Цел: отслабване", "Цел: отслабване", "", 4, null, "Замрази в деня на пазаруване: тиква."] }))
      .toEqual(["Цел: отслабване", "Замрази в деня на пазаруване: тиква."]);
    expect(planNotes({})).toEqual([]);
  });

  // Notes the planner wrote before the site became recipe-only, as stored in older menus (both languages).
  it("leaves out what an older menu's notes say about prices, promotions, the budget, shops and foods at home", () => {
    expect(planNotes({ notes: [
      "В списъка за покупки влизат продукти в промоция тази седмица – чесън.",
      "Менюто използва продукти в промоция тази седмица: банани, кисело мляко.",
      "Сглобени ястия от промоциите тази седмица: сандвич; салата.",
      "Бюджетът включва цели опаковки. Оставете резерв за промени в цените; остатъците вече са платени и не намаляват сумата на касата. Продуктите от килера се приемат за налични.",
      "Няма цени за: Kaufland. Списъкът за пазаруване е само от другите избрани магазини.",
      "Продукти с ориентировъчни цени (2): лук, моркови. Цените са приблизителни оценки по базови или референтни стойности, не са потвърдени оферти от магазините.",
      "Целта е по-ниска сметка: менюто предпочита по-евтините ястия и продуктите в промоция и не харчи остатъка от бюджета за по-скъпи продукти.",
      "С този бюджет менюто дава средно 62 g протеин на възрастен на ден (целта е 80 g). По-голям бюджет позволява повече месо, риба и яйца.",
      "При този бюджет, избраните магазини и хранителните ограничения не постигнахме всички цели за разнообразие и зеленчуци. Опитайте по-голям бюджет или допълнителни магазини.",
      "The budget includes whole packs. Leave room for price changes; leftover contents are already paid for and do not reduce checkout spend. Pantry items are assumed to be available.",
      "Goal: a lower grocery bill. The menu prefers cheaper dishes and promoted products and does not spend the rest of the budget on dearer products.",
      "The shopping list uses promotional prices for garlic.",
      "Quick plates put together from this week's promotions: sandwich; salad.",
      // Lists of shops and products break into pieces at their abbreviations; no piece may be left behind.
      "Няма цени за: BILLA бул. Капитан Райчо Николов 101. Списъкът за пазаруване е само от другите избрани магазини.",
      "В списъка за покупки влизат продукти в промоция тази седмица – яйца 10 бр. Домати, краставици.",
      // Free-text tips of menus the AI wrote.
      "Домашният хляб спестява около 1,20 € на хляб.",
      "Baking your own bread saves about 1 EUR per loaf.",
      "Така спестявате пари всяка седмица.",
    ] })).toEqual([]);
  });

  it("keeps the note that names what an older menu left off its list, without the shops", () => {
    // The old planner left seasonings without a price out of the recipe's ingredient table and out of the list,
    // so for such a menu this note is the only place that names them.
    expect(planNotes({ notes: [
      "Избраните магазини нямат цени за: лимони, чесън, червен пипер. Рецептите ги ползват от вкъщи, затова ги няма в списъка за пазаруване.",
      "The chosen stores have no prices for: lemons, garlic. The recipes use them from home, so they are not on the shopping list.",
    ] })).toEqual([
      "Рецептите ползват и: лимони, чесън, червен пипер. Тях ги няма в списъка за пазаруване.",
      "The recipes also use: lemons, garlic. They are not on the shopping list.",
    ]);
  });

  it("takes only the sentence about money out of a tip and leaves the advice around it", () => {
    expect(planNotes({ notes: [
      "Сгответе двойна порция леща. Тя е по-евтина от месото. Охладете я до два часа и я пазете в хладилник до 3 дни.",
      "Cook a double batch of lentils. They are cheaper than meat. Cool them within two hours and keep them in the fridge for up to 3 days.",
      // Not about money or the household's shops: these stay as they are.
      "Cooked rice stores safely for one day in the fridge. Reheat it until steaming hot.",
      "Консервата спестява варенето.",
      "В магазина проверете етикета за следи от алергени.",
    ] })).toEqual([
      "Сгответе двойна порция леща. Охладете я до два часа и я пазете в хладилник до 3 дни.",
      "Cook a double batch of lentils. Cool them within two hours and keep them in the fridge for up to 3 days.",
      "Cooked rice stores safely for one day in the fridge. Reheat it until steaming hot.",
      "Консервата спестява варенето.",
      "В магазина проверете етикета за следи от алергени.",
    ]);
  });

  it("keeps the rest of such a note, and every note that says nothing about those subjects", () => {
    expect(planNotes({ notes: [
      "1 дни са под ориентировъчната цел от 400 g плодове и зеленчуци за възрастен. Избраните магазини, бюджетът и ограниченията може да ограничават избора.",
      "Част от общите хранителни цели за възрастни не са постигнати с този бюджет, магазини и ограничения. Менюто не е потвърдено като пълноценен индивидуален хранителен план.",
      "Яйцата се повтарят често в този ограничен избор. Допълнителни магазини или по-гъвкави предпочитания могат да подобрят разнообразието; това е цел за разнообразие, не медицинско ограничение.",
      "За 2 хранения няма подходяща рецепта при избраните магазини и ограничения; те са оставени празни.",
      "2 meals have no suitable recipe with the chosen stores and restrictions; they are left empty.",
      "Замрази в деня на пазаруване: Пилешко филе. Размрази в хладилника вечерта преди ястието.",
      "Краткотрайните продукти са планирани за първите 48 часа след пазаруване. Проверете срока на годност на опаковката.",
      "Избраните хранения са частичен план; не оценяват пълния дневен хранителен прием.",
      "Goal: weight loss. Adult portions are sized for about 1800 kcal a day. This is a general reference, not medical advice; with a medical condition, pregnancy or breastfeeding, ask your doctor.",
    ] })).toEqual([
      "1 дни са под ориентировъчната цел от 400 g плодове и зеленчуци за възрастен.",
      "Менюто не е потвърдено като пълноценен индивидуален хранителен план.",
      "Яйцата се повтарят често в този ограничен избор.",
      "За 2 хранения няма подходяща рецепта при тези ограничения; те са оставени празни.",
      "2 meals have no suitable recipe with these restrictions; they are left empty.",
      "Замрази в деня на пазаруване: Пилешко филе. Размрази в хладилника вечерта преди ястието.",
      "Краткотрайните продукти са планирани за първите 48 часа след пазаруване. Проверете срока на годност на опаковката.",
      "Избраните хранения са частичен план; не оценяват пълния дневен хранителен прием.",
      "Goal: weight loss. Adult portions are sized for about 1800 kcal a day. This is a general reference, not medical advice; with a medical condition, pregnancy or breastfeeding, ask your doctor.",
    ]);
  });
});
