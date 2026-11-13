/**
 * Composed meals ("сглобени ястия"): quick, familiar Bulgarian plates put together from products that are on
 * promotion this week: a main, a side and a salad or bread, rather than one dish on its own.
 *
 * How they were chosen (13 Nov 2026): the combinations Bulgarian cooking sites and shoppers list for quick lunches and
 * dinners and for "what to cook with mince" (1001recepti.com, recepti.gotvach.bg, kakvodasgotvq.bg, vinoimeze.bg;
 * the classic руска салата and овчарска салата). Every plate here uses only catalogue ingredients, so prices, allergens,
 * diets and nutrition are checked exactly like any library recipe. Quantities are for one adult.
 *
 * A composed meal enters the week's pool only when at least one of its `promoKeys` is on promotion for the shopping
 * date (see planner.ts), so the generator builds meals from this week's discounts; the usual budget, variety, safety
 * and balance rules then decide whether it is used.
 */
import type { LibraryRecipe } from "./recipes.js";

export interface ComposedMeal extends LibraryRecipe {
  /** Ingredients whose promotion brings this plate into the week's menu. */
  promoKeys: string[];
}

const MAIN: LibraryRecipe["meals"] = ["lunch", "dinner"];

export const COMPOSED_MEALS: ComposedMeal[] = [
  {
    id: "cmp-russian-salad-salami", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Руска салата със салам, лютеница и хляб", en: "Russian salad with salami, lyutenitsa and bread" },
    promoKeys: ["salami", "lutenitsa", "mayonnaise", "pickles"],
    ingredients: [["potatoes", 160, "g"], ["carrots", 50, "g"], ["frozen_peas", 40, "g"], ["pickles", 40, "g"], ["eggs", 1, "pc"],
      ["mayonnaise", 30, "g"], ["salami", 60, "g"], ["lutenitsa", 40, "g"], ["bread_white", 70, "g"]],
    steps: {
      bg: ["Сварете картофите и морковите с кората 25 минути, а яйцето 10 минути; грахът – последните 3 минути.",
        "Обелете и нарежете на кубчета картофите, морковите, яйцето и киселите краставички; смесете с граха и майонезата.",
        "Сервирайте с нарязан салам, лютеница и филия хляб."],
      en: ["Boil potatoes and carrots in their skins for 25 minutes and the egg for 10; add the peas for the last 3 minutes.",
        "Peel and dice potatoes, carrots, egg and gherkins; mix with the peas and mayonnaise.",
        "Serve with sliced salami, lyutenitsa and a slice of bread."],
    },
  },
  {
    id: "cmp-kebapcheta-potatoes-shopska", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "mince",
    name: { bg: "Кебапчета с картофи на фурна и шопска салата", en: "Kebapcheta with oven potatoes and shopska salad" },
    promoKeys: ["kebapcheta", "potatoes", "white_cheese"],
    ingredients: [["kebapcheta", 180, "g"], ["potatoes", 250, "g"], ["sunflower_oil", 15, "ml"], ["tomatoes", 100, "g"],
      ["cucumbers", 80, "g"], ["peppers", 50, "g"], ["white_cheese", 40, "g"], ["lutenitsa", 30, "g"]],
    steps: {
      bg: ["Нарежете картофите на резени, овкусете с олио и сол и печете 30 минути на 200°C.",
        "Изпечете кебапчетата на тиган или скара по 5–6 минути от всяка страна, докато се изпекат изцяло.",
        "Нарежете доматите, краставиците и чушката, настържете сиренето отгоре и сервирайте с лютеница."],
      en: ["Slice the potatoes, toss with oil and salt and roast for 30 minutes at 200°C.",
        "Cook the kebapcheta in a pan or on a grill for 5–6 minutes a side, until cooked through.",
        "Chop tomatoes, cucumber and pepper, grate the cheese on top and serve with lyutenitsa."],
    },
  },
  {
    id: "cmp-frankfurters-mash-pickles", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Кренвирши с картофено пюре и кисели краставички", en: "Frankfurters with mashed potatoes and gherkins" },
    promoKeys: ["frankfurters", "pickles"],
    ingredients: [["frankfurters", 150, "g"], ["potatoes", 250, "g"], ["milk", 50, "ml"], ["butter", 10, "g"], ["pickles", 50, "g"],
      ["tomatoes", 80, "g"]],
    steps: {
      bg: ["Сварете обелените картофи 20 минути, отцедете и намачкайте с топлото мляко и маслото.",
        "Загрейте кренвиршите 5 минути в гореща (не кипяща) вода.",
        "Сервирайте с пюрето, киселите краставички и нарязан домат."],
      en: ["Boil the peeled potatoes for 20 minutes, drain and mash with the warm milk and butter.",
        "Heat the frankfurters for 5 minutes in hot (not boiling) water.",
        "Serve with the mash, gherkins and sliced tomato."],
    },
  },
  {
    id: "cmp-cold-meze-lukanka", meals: ["dinner"], prepMinutes: 10, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Студено мезе: луканка, сирене, маслини, зеленчуци и хляб", en: "Cold meze: lukanka, white cheese, olives, vegetables and bread" },
    promoKeys: ["lukanka", "olives", "white_cheese"],
    ingredients: [["lukanka", 50, "g"], ["white_cheese", 60, "g"], ["olives", 30, "g"], ["peppers", 100, "g"], ["cucumbers", 80, "g"],
      ["tomatoes", 80, "g"], ["bread_wholegrain", 80, "g"]],
    steps: {
      bg: ["Нарежете луканката на тънки кръгчета, а сиренето на кубчета.", "Нарежете чушката, краставицата и домата.",
        "Подредете всичко с маслините и хляба в една чиния."],
      en: ["Slice the lukanka thinly and cube the cheese.", "Cut the pepper, cucumber and tomato.",
        "Arrange everything on a plate with the olives and bread."],
    },
  },
  {
    id: "cmp-chicken-pan-salad-bread", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "chicken",
    name: { bg: "Пилешко филе на тиган със салата и хляб", en: "Pan-fried chicken breast with salad and bread" },
    promoKeys: ["chicken_breast"],
    ingredients: [["chicken_breast", 180, "g"], ["sunflower_oil", 10, "ml"], ["tomatoes", 120, "g"], ["cucumbers", 100, "g"],
      ["onions", 20, "g"], ["bread_white", 60, "g"], ["salt", 2, "g"]],
    steps: {
      bg: ["Разрежете филето на две по-тънки пържоли, посолете и изпечете в олиото по 5–6 минути от страна, до пълно изпичане.",
        "Нарежете доматите, краставицата и лука за салата; овкусете със сол.", "Сервирайте с хляб."],
      en: ["Halve the breast into thinner steaks, salt and cook in the oil for 5–6 minutes a side, until cooked through.",
        "Cut tomatoes, cucumber and onion for a salad; season with salt.", "Serve with bread."],
    },
  },
  {
    id: "cmp-pork-neck-potatoes-salad", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Свински пържоли с картофи и зелена салата", en: "Pork neck steaks with potatoes and green salad" },
    promoKeys: ["pork_neck"],
    ingredients: [["pork_neck", 200, "g"], ["potatoes", 250, "g"], ["sunflower_oil", 15, "ml"], ["lettuce", 60, "g"],
      ["cucumbers", 60, "g"], ["lemons", 15, "g"], ["salt", 2, "g"]],
    steps: {
      bg: ["Печете нарязаните картофи с половината олио 30 минути на 200°C.",
        "Изпечете пържолите в останалото олио по 6–7 минути от страна, до пълно изпичане; посолете.",
        "Нарежете марулята и краставицата и овкусете с лимон."],
      en: ["Roast the cut potatoes with half the oil for 30 minutes at 200°C.",
        "Cook the steaks in the rest of the oil for 6–7 minutes a side, until cooked through; salt them.",
        "Cut the lettuce and cucumber and dress with lemon."],
    },
  },
  {
    id: "cmp-tuna-salad-bread", meals: MAIN, prepMinutes: 10, difficulty: "novice", cuisine: "mediterranean", protein: "fish",
    name: { bg: "Салата с риба тон, домати и хляб", en: "Tuna salad with tomatoes and bread" },
    promoKeys: ["tuna_canned"],
    ingredients: [["tuna_canned", 100, "g"], ["lettuce", 60, "g"], ["tomatoes", 100, "g"], ["cucumbers", 80, "g"],
      ["olive_oil", 10, "ml"], ["lemons", 15, "g"], ["bread_wholegrain", 90, "g"]],
    steps: {
      bg: ["Нарежете марулята, доматите и краставицата.", "Добавете отцедената риба тон, зехтина и лимоновия сок.", "Сервирайте с хляб."],
      en: ["Cut the lettuce, tomatoes and cucumber.", "Add the drained tuna, olive oil and lemon juice.", "Serve with bread."],
    },
  },
  {
    id: "cmp-ham-cheese-toasts", meals: ["breakfast"], prepMinutes: 15, difficulty: "novice", cuisine: "international", protein: "pork",
    name: { bg: "Топли сандвичи с шунка, кашкавал и домат", en: "Warm ham, kashkaval and tomato sandwiches" },
    promoKeys: ["ham", "kashkaval"],
    ingredients: [["bread_white", 90, "g"], ["ham", 50, "g"], ["kashkaval", 35, "g"], ["tomatoes", 80, "g"], ["butter", 8, "g"]],
    steps: {
      bg: ["Намажете филиите с тънко масло.", "Подредете шунката, домата и настъргания кашкавал.", "Запечете 5–6 минути до разтопяване на кашкавала."],
      en: ["Butter the bread thinly.", "Top with ham, tomato and grated kashkaval.", "Bake for 5–6 minutes until the cheese melts."],
    },
  },
  {
    id: "cmp-eggs-frankfurters", meals: ["breakfast"], prepMinutes: 15, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Яйца на очи с кренвирш, домат и хляб", en: "Fried eggs with frankfurter, tomato and bread" },
    promoKeys: ["frankfurters"],
    ingredients: [["eggs", 2, "pc"], ["frankfurters", 50, "g"], ["sunflower_oil", 8, "ml"], ["tomatoes", 80, "g"], ["bread_white", 50, "g"]],
    steps: {
      bg: ["Нарежете кренвирша на кръгчета и го запържете 2 минути в олиото.", "Счупете яйцата отгоре и пържете до стегнат белтък.",
        "Сервирайте с нарязан домат и хляб."],
      en: ["Slice the frankfurter and fry it in the oil for 2 minutes.", "Crack the eggs on top and fry until the whites are set.",
        "Serve with sliced tomato and bread."],
    },
  },
  {
    id: "cmp-lutenitsa-cheese-toast", meals: ["breakfast"], prepMinutes: 5, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Филии с лютеница, сирене и краставица", en: "Bread with lyutenitsa, white cheese and cucumber" },
    promoKeys: ["lutenitsa", "white_cheese"],
    ingredients: [["bread_white", 90, "g"], ["lutenitsa", 40, "g"], ["white_cheese", 50, "g"], ["cucumbers", 60, "g"]],
    steps: {
      bg: ["Намажете филиите с лютеница.", "Натрошете сиренето отгоре.", "Сервирайте с нарязана краставица."],
      en: ["Spread the bread with lyutenitsa.", "Crumble the cheese on top.", "Serve with sliced cucumber."],
    },
  },
];
