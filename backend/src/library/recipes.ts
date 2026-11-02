/**
 * The КоШиЯм recipe library: home cooking that menus are built from without an AI. Every recipe uses only
 * ingredients from public.ingredients (checked by test/library.test.ts), with quantities for ONE adult portion in
 * the unit of the ingredient's base unit (g for kg, ml for l, pc for pieces). Calories and macros are computed from
 * the ingredient table, never typed in.
 *
 * Writing rules (the allergy safety net reads names and steps, see domain/safety.ts): a recipe's text may only name
 * foods that are in its own ingredient list, so a dish never mentions bread, cheese, butter or cream it does not use.
 *
 * When the chosen stores do not sell an ingredient, the planner may swap in a close substitute (SUBSTITUTES) or, for
 * seasonings and aromatics (OPTIONAL), leave it to the household's kitchen; see planner.ts.
 */
import { EXTRA_RECIPES } from "./extraRecipes.js";
import type { Cuisine, Difficulty, MealType, RecipeUnit } from "../domain/types.js";

/** The main protein, so a day does not serve the same one twice and a week rotates through them. */
export type Protein = "chicken" | "turkey" | "pork" | "beef" | "mince" | "fish" | "legumes" | "eggs" | "dairy" | "tofu" | "veg";

export interface LibraryRecipe {
  id: string;
  name: { bg: string; en: string };
  meals: MealType[];
  ingredients: [ingredientId: string, quantityPerPortion: number, unit: RecipeUnit][];
  steps: { bg: string[]; en: string[] };
  prepMinutes: number;
  difficulty: Difficulty;
  cuisine: Cuisine;
  protein: Protein;
}

const MAIN: MealType[] = ["lunch", "dinner"];

export const LIBRARY: LibraryRecipe[] = [
  ...EXTRA_RECIPES,
  // ------------------------------------------------------------------------------------------- breakfast
  {
    id: "lib-oats-apple-honey", meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "dairy",
    name: { bg: "Овесена каша с ябълка и мед", en: "Oat porridge with apple and honey" },
    ingredients: [["oats", 60, "g"], ["milk", 200, "ml"], ["apples", 100, "g"], ["honey", 10, "g"]],
    steps: {
      bg: ["Сварете овесените ядки в прясното мляко 5 минути, като бъркате.", "Настържете ябълката и я добавете.", "Сервирайте с мед отгоре."],
      en: ["Simmer the oats in the milk for 5 minutes, stirring.", "Grate in the apple.", "Serve topped with honey."],
    },
  },
  {
    id: "lib-oats-banana-walnut", meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Овесена каша с банан и орехи", en: "Oat porridge with banana and walnuts" },
    ingredients: [["oats", 60, "g"], ["bananas", 100, "g"], ["walnuts", 15, "g"]],
    steps: {
      bg: ["Сварете овесените ядки в 250 мл вода 5 минути.", "Намачкайте половината банан в кашата, а другата половина нарежете отгоре.", "Поръсете с натрошени орехи."],
      en: ["Simmer the oats in 250 ml water for 5 minutes.", "Mash half the banana into the porridge and slice the rest on top.", "Sprinkle with crushed walnuts."],
    },
  },
  {
    id: "lib-popara", meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Попара", en: "Popara (bread, milk and white cheese)" },
    ingredients: [["bread_white", 80, "g"], ["milk", 200, "ml"], ["white_cheese", 40, "g"], ["butter", 5, "g"], ["sugar", 5, "g"]],
    steps: {
      bg: ["Нарежете хляба на хапки в купа.", "Загрейте млякото със захарта и го залейте отгоре.", "Добавете натрошеното сирене и парче краве масло."],
      en: ["Cut the bread into bite-sized pieces in a bowl.", "Heat the milk with the sugar and pour it over.", "Add the white cheese, broken into pieces, and a knob of butter."],
    },
  },
  {
    id: "lib-mishmash", meals: ["breakfast"], prepMinutes: 20, difficulty: "novice", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Мишмаш", en: "Mishmash (eggs with peppers and tomatoes)" },
    ingredients: [["eggs", 2, "pc"], ["tomatoes", 120, "g"], ["peppers", 80, "g"], ["onions", 40, "g"], ["white_cheese", 40, "g"], ["sunflower_oil", 10, "ml"]],
    steps: {
      bg: ["Задушете нарязания лук и чушки в олиото 8 минути.", "Добавете нарязаните домати и гответе още 5 минути.", "Разбъркайте вътре яйцата и натрошеното сирене, докато яйцата се стегнат."],
      en: ["Soften the chopped onion and peppers in the oil for 8 minutes.", "Add the chopped tomatoes and cook 5 minutes more.", "Stir in the eggs and the white cheese, broken up, until the eggs set."],
    },
  },
  {
    id: "lib-french-toast", meals: ["breakfast"], prepMinutes: 15, difficulty: "novice", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Пържени филийки с мед", en: "Fried bread slices with honey" },
    ingredients: [["bread_white", 80, "g"], ["eggs", 1, "pc"], ["milk", 50, "ml"], ["sunflower_oil", 15, "ml"], ["honey", 10, "g"]],
    steps: {
      bg: ["Разбийте яйцето с млякото.", "Потопете филийките хляб и ги изпържете от двете страни в олиото.", "Сервирайте с мед."],
      en: ["Beat the egg with the milk.", "Dip the bread slices and fry both sides in the oil.", "Serve with honey."],
    },
  },
  {
    id: "lib-yogurt-honey-walnut", meals: ["breakfast", "snack"], prepMinutes: 5, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Кисело мляко с мед и орехи", en: "Yogurt with honey and walnuts" },
    ingredients: [["yogurt", 200, "g"], ["honey", 15, "g"], ["walnuts", 20, "g"]],
    steps: {
      bg: ["Сложете киселото мляко в купичка.", "Полейте с мед и поръсете с натрошени орехи."],
      en: ["Spoon the yogurt into a bowl.", "Drizzle with honey and sprinkle with crushed walnuts."],
    },
  },
  {
    id: "lib-mekitsi", meals: ["breakfast"], prepMinutes: 30, difficulty: "moderate", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Мекици със сирене", en: "Mekitsi (fried dough) with white cheese" },
    ingredients: [["flour", 80, "g"], ["yogurt", 60, "g"], ["eggs", 0.5, "pc"], ["baking_powder", 3, "g"], ["sunflower_oil", 30, "ml"], ["white_cheese", 30, "g"]],
    steps: {
      bg: ["Смесете киселото мляко, яйцето и бакпулвера, после добавете брашното до меко тесто.", "Оставете тестото 15 минути.", "Разстелете парчета тесто с намаслени ръце и ги изпържете в олиото.", "Сервирайте с натрошено сирене."],
      en: ["Mix the yogurt, egg and baking powder, then add flour to a soft dough.", "Rest the dough for 15 minutes.", "Stretch pieces with oiled hands and fry them in the oil.", "Serve with the white cheese, broken into pieces."],
    },
  },
  {
    id: "lib-omelette-spinach", meals: ["breakfast"], prepMinutes: 15, difficulty: "novice", cuisine: "international", protein: "eggs",
    name: { bg: "Омлет със спанак и сирене", en: "Omelette with spinach and white cheese" },
    ingredients: [["eggs", 3, "pc"], ["frozen_spinach", 80, "g"], ["white_cheese", 40, "g"], ["butter", 10, "g"]],
    steps: {
      bg: ["Задушете спанака в краве масло, докато изпари водата.", "Разбийте яйцата, залейте спанака и поръсете със сиренето.", "Гответе на слаб огън под капак 5 минути."],
      en: ["Cook the spinach in the butter until the water evaporates.", "Beat the eggs, pour over the spinach and add the white cheese.", "Cook on low heat under a lid for 5 minutes."],
    },
  },
  {
    id: "lib-tofu-scramble", meals: ["breakfast"], prepMinutes: 15, difficulty: "novice", cuisine: "international", protein: "tofu",
    name: { bg: "Тофу на тиган с чушки и домати", en: "Tofu scramble with peppers and tomatoes" },
    ingredients: [["tofu", 120, "g"], ["tomatoes", 100, "g"], ["peppers", 60, "g"], ["onions", 30, "g"], ["sunflower_oil", 10, "ml"], ["paprika", 1, "g"]],
    steps: {
      bg: ["Задушете лука и чушките в олиото 6 минути.", "Натрошете тофуто в тигана, добавете червения пипер и доматите.", "Гответе още 5 минути и посолете."],
      en: ["Soften the onion and peppers in the oil for 6 minutes.", "Break the tofu into the pan with a fork, add the paprika and tomatoes.", "Cook 5 minutes more and season with salt."],
    },
  },
  {
    id: "lib-toast-kashkaval", meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "dairy",
    name: { bg: "Сандвич с кашкавал и домат", en: "Kashkaval and tomato sandwich" },
    ingredients: [["bread_wholegrain", 80, "g"], ["kashkaval", 40, "g"], ["tomatoes", 80, "g"], ["butter", 5, "g"]],
    steps: {
      bg: ["Намажете филийките с тънко краве масло.", "Сложете кашкавал и резени домат.", "Запечете в тостер или фурна 5 минути."],
      en: ["Spread the bread thinly with butter.", "Top with kashkaval and tomato slices.", "Toast in a toaster or oven for 5 minutes."],
    },
  },
  {
    id: "lib-cottage-banana", meals: ["breakfast", "snack"], prepMinutes: 5, difficulty: "novice", cuisine: "international", protein: "dairy",
    name: { bg: "Извара с банан и мед", en: "Cottage cheese with banana and honey" },
    ingredients: [["cottage_cheese", 150, "g"], ["bananas", 100, "g"], ["honey", 10, "g"]],
    steps: {
      bg: ["Нарежете банана върху изварата.", "Полейте с мед."],
      en: ["Slice the banana over the cottage cheese.", "Drizzle with honey."],
    },
  },
  {
    id: "lib-palachinki", meals: ["breakfast"], prepMinutes: 25, difficulty: "moderate", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Палачинки с мед", en: "Thin pancakes with honey" },
    ingredients: [["flour", 50, "g"], ["milk", 120, "ml"], ["eggs", 1, "pc"], ["sunflower_oil", 10, "ml"], ["honey", 15, "g"]],
    steps: {
      bg: ["Разбийте яйцето с млякото и брашното до гладка смес.", "Изпечете тънки палачинки в намазан с олио тиган.", "Намажете с мед и навийте."],
      en: ["Whisk the egg, milk and flour into a smooth batter.", "Cook thin pancakes in a lightly oiled pan.", "Spread with honey and roll up."],
    },
  },
  {
    id: "lib-rice-pudding", meals: ["breakfast"], prepMinutes: 30, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Мляко с ориз", en: "Rice pudding" },
    ingredients: [["rice", 50, "g"], ["milk", 250, "ml"], ["sugar", 15, "g"]],
    steps: {
      bg: ["Сварете ориза в малко вода 5 минути.", "Добавете млякото и захарта и варете на слаб огън 20 минути, като бъркате.", "Сервирайте топло или студено."],
      en: ["Boil the rice in a little water for 5 minutes.", "Add the milk and sugar and simmer 20 minutes, stirring.", "Serve warm or chilled."],
    },
  },

  {
    id: "lib-oats-apple", meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Овесена каша с печена ябълка", en: "Oat porridge with stewed apple" },
    ingredients: [["oats", 60, "g"], ["apples", 150, "g"], ["sugar", 5, "g"]],
    steps: {
      bg: ["Нарежете ябълката на кубчета и я задушете със захарта и малко вода 5 минути.", "Сварете овесените ядки в 250 мл вода 5 минути.", "Сервирайте кашата с ябълката отгоре."],
      en: ["Dice the apple and stew it with the sugar and a splash of water for 5 minutes.", "Simmer the oats in 250 ml water for 5 minutes.", "Serve the porridge topped with the apple."],
    },
  },
  {
    id: "lib-potatoes-peppers-pan", meals: ["breakfast"], prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Картофи на тиган с чушки и лук", en: "Pan-fried potatoes with peppers and onion" },
    ingredients: [["potatoes", 200, "g"], ["peppers", 80, "g"], ["onions", 40, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 1, "g"], ["salt", 2, "g"]],
    steps: {
      bg: ["Нарежете картофите на малки кубчета и ги запържете в олиото 12 минути.", "Добавете нарязаните чушки и лук и гответе още 8 минути.", "Поръсете с червен пипер и сол."],
      en: ["Dice the potatoes small and fry them in the oil for 12 minutes.", "Add the sliced peppers and onion and cook 8 minutes more.", "Season with paprika and salt."],
    },
  },
  {
    id: "lib-panagyurski-eggs", meals: ["breakfast", "lunch"], prepMinutes: 15, difficulty: "moderate", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Яйца по панагюрски", en: "Panagyurishte-style poached eggs on garlic yogurt" },
    ingredients: [["eggs", 2, "pc"], ["yogurt", 150, "g"], ["white_cheese", 30, "g"], ["garlic", 3, "g"], ["butter", 10, "g"], ["paprika", 1, "g"]],
    steps: {
      bg: ["Разбъркайте киселото мляко с чесъна и натрошеното сирене и го разпределете в чиния.", "Сварете яйцата без черупка в леко вряща вода 3 минути и ги сложете отгоре.", "Запържете червения пипер за секунди в краве масло и полейте."],
      en: ["Mix the yogurt with the garlic and the white cheese, broken up, and spread it on a plate.", "Poach the eggs in barely simmering water for 3 minutes and set them on top.", "Sizzle the paprika in the butter for a few seconds and pour over."],
    },
  },

  {
    id: "lib-scrambled-eggs-cheese", meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Бъркани яйца със сирене", en: "Scrambled eggs with white cheese" },
    ingredients: [["eggs", 3, "pc"], ["white_cheese", 40, "g"], ["butter", 10, "g"]],
    steps: {
      bg: ["Разтопете маслото в тиган на слаб огън.", "Разбийте яйцата с натрошеното сирене и ги изсипете в тигана.", "Бъркайте 3-4 минути, докато яйцата се стегнат."],
      en: ["Melt the butter in a pan on low heat.", "Beat the eggs with the white cheese, broken up, and pour them in.", "Stir for 3-4 minutes until the eggs set."],
    },
  },
  {
    id: "lib-eggs-potatoes-pan", meals: ["breakfast"], prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Пържени картофи с яйца", en: "Pan-fried potatoes with eggs" },
    ingredients: [["potatoes", 200, "g"], ["eggs", 2, "pc"], ["sunflower_oil", 15, "ml"], ["salt", 2, "g"]],
    steps: {
      bg: ["Нарежете картофите на малки кубчета и ги запържете в олиото 15 минути.", "Направете място в тигана и счупете яйцата.", "Гответе още 3 минути и посолете."],
      en: ["Dice the potatoes small and fry them in the oil for 15 minutes.", "Make room in the pan and crack in the eggs.", "Cook 3 minutes more and season with salt."],
    },
  },

  // ------------------------------------------------------------------------------------------- snacks
  {
    id: "lib-apple-walnuts", meals: ["snack"], prepMinutes: 2, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Ябълка с орехи", en: "Apple with walnuts" },
    ingredients: [["apples", 150, "g"], ["walnuts", 20, "g"]],
    steps: { bg: ["Нарежете ябълката и я сервирайте с шепа орехи."], en: ["Slice the apple and serve with a handful of walnuts."] },
  },
  {
    id: "lib-yogurt-banana", meals: ["snack"], prepMinutes: 3, difficulty: "novice", cuisine: "international", protein: "dairy",
    name: { bg: "Кисело мляко с банан", en: "Yogurt with banana" },
    ingredients: [["yogurt", 150, "g"], ["bananas", 100, "g"]],
    steps: { bg: ["Нарежете банана в киселото мляко."], en: ["Slice the banana into the yogurt."] },
  },
  {
    id: "lib-orange", meals: ["snack"], prepMinutes: 2, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Портокал", en: "Orange" },
    ingredients: [["oranges", 200, "g"]],
    steps: { bg: ["Обелете портокала и го разделете на резенчета."], en: ["Peel the orange and split it into segments."] },
  },
  {
    id: "lib-cheese-tomato-slice", meals: ["snack"], prepMinutes: 5, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Филия със сирене и домат", en: "Bread slice with white cheese and tomato" },
    ingredients: [["bread_white", 50, "g"], ["white_cheese", 40, "g"], ["tomatoes", 80, "g"]],
    steps: { bg: ["Сложете сиренето и резени домат върху филията хляб."], en: ["Top the bread slice with white cheese and tomato slices."] },
  },
  {
    id: "lib-egg-cucumber", meals: ["snack"], prepMinutes: 12, difficulty: "novice", cuisine: "international", protein: "eggs",
    name: { bg: "Варено яйце с краставица", en: "Boiled egg with cucumber" },
    ingredients: [["eggs", 1, "pc"], ["cucumbers", 100, "g"], ["salt", 1, "g"]],
    steps: { bg: ["Сварете яйцето 9 минути.", "Сервирайте с нарязана краставица и щипка сол."], en: ["Boil the egg for 9 minutes.", "Serve with sliced cucumber and a pinch of salt."] },
  },
  {
    id: "lib-banana-walnuts", meals: ["snack"], prepMinutes: 2, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Банан с орехи", en: "Banana with walnuts" },
    ingredients: [["bananas", 120, "g"], ["walnuts", 15, "g"]],
    steps: { bg: ["Сервирайте банана с няколко ореха."], en: ["Serve the banana with a few walnuts."] },
  },
  {
    id: "lib-carrot-sticks", meals: ["snack"], prepMinutes: 5, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Моркови на пръчици с лимон", en: "Carrot sticks with lemon" },
    ingredients: [["carrots", 150, "g"], ["lemons", 10, "g"], ["salt", 1, "g"]],
    steps: { bg: ["Нарежете морковите на пръчици, полейте с лимонов сок и посолете леко."], en: ["Cut the carrots into sticks, add a squeeze of lemon and a pinch of salt."] },
  },

  {
    id: "lib-apple", meals: ["snack"], prepMinutes: 1, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Ябълка", en: "Apple" },
    ingredients: [["apples", 180, "g"]],
    steps: { bg: ["Измийте ябълката и я нарежете на резени."], en: ["Wash the apple and cut it into slices."] },
  },

  // ------------------------------------------------------------------------------------------- soups
  {
    id: "lib-bob-chorba", meals: MAIN, prepMinutes: 90, difficulty: "novice", cuisine: "bulgarian", protein: "legumes",
    name: { bg: "Боб чорба", en: "Bulgarian bean soup" },
    ingredients: [["dry_beans", 80, "g"], ["onions", 60, "g"], ["carrots", 50, "g"], ["peppers", 40, "g"], ["tomato_passata", 40, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Накиснете боба вечерта, после го сварете в прясна вода около час.", "Задушете в олиото нарязаните лук, морков и чушка.", "Добавете зеленчуците, доматеното пюре и червения пипер към боба.", "Варете още 20 минути и посолете."],
      en: ["Soak the beans overnight, then simmer in fresh water for about an hour.", "Soften the chopped onion, carrot and pepper in the oil.", "Add the vegetables, passata and paprika to the beans.", "Simmer 20 minutes more and season with salt."],
    },
  },
  {
    id: "lib-leshta-chorba", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "legumes",
    name: { bg: "Леща чорба", en: "Lentil soup" },
    ingredients: [["lentils", 80, "g"], ["onions", 50, "g"], ["carrots", 50, "g"], ["tomatoes", 80, "g"], ["garlic", 5, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете нарязания лук и морков в олиото.", "Добавете измитата леща, червения пипер и 600 мл вода на порция.", "Варете 25 минути, добавете нарязаните домати и чесъна и варете още 10 минути."],
      en: ["Soften the chopped onion and carrot in the oil.", "Add the rinsed lentils, paprika and 600 ml water per portion.", "Simmer 25 minutes, add the chopped tomatoes and garlic and cook 10 minutes more."],
    },
  },
  {
    id: "lib-chicken-soup", meals: MAIN, prepMinutes: 50, difficulty: "novice", cuisine: "bulgarian", protein: "chicken",
    name: { bg: "Пилешка супа", en: "Chicken soup" },
    ingredients: [["chicken_breast", 100, "g"], ["potatoes", 100, "g"], ["carrots", 50, "g"], ["onions", 40, "g"], ["rice", 20, "g"], ["lemons", 15, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете пилешкото месо 25 минути, извадете го и го накъсайте.", "В бульона сварете нарязаните картофи, морков, лук и ориза за 20 минути.", "Върнете месото, посолете и подкиселете с лимонов сок."],
      en: ["Simmer the chicken for 25 minutes, lift it out and shred it.", "Cook the diced potato, carrot, onion and the rice in the broth for 20 minutes.", "Return the chicken, season and add lemon juice."],
    },
  },
  {
    id: "lib-fish-soup", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "fish",
    name: { bg: "Рибена чорба от хек", en: "Hake fish soup" },
    ingredients: [["hake", 120, "g"], ["potatoes", 120, "g"], ["carrots", 50, "g"], ["onions", 40, "g"], ["tomatoes", 60, "g"], ["lemons", 15, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете нарязаните картофи, морков и лук с олиото 15 минути.", "Добавете нарязаните домати и хека на парчета.", "Варете 10 минути, посолете и добавете лимонов сок."],
      en: ["Simmer the diced potato, carrot and onion with the oil for 15 minutes.", "Add the chopped tomatoes and the hake in pieces.", "Cook 10 minutes, season and add lemon juice."],
    },
  },
  {
    id: "lib-pumpkin-soup", meals: MAIN, prepMinutes: 35, difficulty: "novice", cuisine: "mediterranean", protein: "veg",
    name: { bg: "Тиквена супа", en: "Pumpkin soup" },
    ingredients: [["pumpkin", 300, "g"], ["onions", 40, "g"], ["carrots", 40, "g"], ["potatoes", 80, "g"], ["olive_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука в зехтина.", "Добавете тиквата, моркова и картофа на кубчета и вода колкото да ги покрие.", "Варете 20 минути, пасирайте и посолете."],
      en: ["Soften the onion in the olive oil.", "Add the diced pumpkin, carrot and potato and water to cover.", "Simmer 20 minutes, blend smooth and season."],
    },
  },
  {
    id: "lib-veg-soup", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Зеленчукова супа", en: "Vegetable soup" },
    ingredients: [["frozen_mixed_veg", 150, "g"], ["potatoes", 100, "g"], ["onions", 40, "g"], ["tomato_passata", 30, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука в олиото.", "Добавете картофите на кубчета, зеленчуците, доматеното пюре и вода.", "Варете 20 минути и посолете."],
      en: ["Soften the onion in the oil.", "Add the diced potatoes, the vegetables, the passata and water.", "Simmer 20 minutes and season."],
    },
  },
  {
    id: "lib-mushroom-soup", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "international", protein: "dairy",
    name: { bg: "Гъбена супа със сметана", en: "Mushroom soup with cream" },
    ingredients: [["mushrooms", 150, "g"], ["potatoes", 150, "g"], ["onions", 30, "g"], ["cream", 50, "ml"], ["butter", 10, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука и нарязаните гъби в краве масло 8 минути.", "Добавете картофите на кубчета и вода и варете 15 минути.", "Добавете сметаната, загрейте и посолете."],
      en: ["Cook the onion and sliced mushrooms in the butter for 8 minutes.", "Add the diced potatoes and water and simmer 15 minutes.", "Stir in the cream, heat through and season."],
    },
  },
  {
    id: "lib-tarator", meals: ["lunch"], prepMinutes: 10, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Таратор с хляб", en: "Tarator (cold yogurt soup) with bread" },
    ingredients: [["yogurt", 200, "g"], ["cucumbers", 150, "g"], ["walnuts", 15, "g"], ["garlic", 4, "g"], ["sunflower_oil", 10, "ml"], ["bread_white", 60, "g"], ["salt", 2, "g"]],
    steps: {
      bg: ["Разбийте киселото мляко със 100 мл студена вода.", "Добавете ситно нарязаната краставица, чесъна, олиото и сол.", "Поръсете с натрошени орехи и сервирайте с хляб."],
      en: ["Whisk the yogurt with 100 ml cold water.", "Add the finely diced cucumber, garlic, oil and salt.", "Sprinkle with crushed walnuts and serve with bread."],
    },
  },

  // ------------------------------------------------------------------------------------------- mince
  {
    id: "lib-musaka", meals: MAIN, prepMinutes: 70, difficulty: "moderate", cuisine: "bulgarian", protein: "mince",
    name: { bg: "Мусака", en: "Moussaka (potatoes and mince)" },
    ingredients: [["potatoes", 250, "g"], ["mixed_mince", 120, "g"], ["onions", 50, "g"], ["tomatoes", 60, "g"], ["eggs", 1, "pc"], ["yogurt", 80, "g"], ["flour", 10, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете каймата с лука в олиото, добавете червения пипер и доматите.", "Смесете с картофите на кубчета, сложете в тава и налейте малко вода.", "Печете 40 минути на 200°.", "Разбийте яйцата, киселото мляко и брашното, залейте и печете още 15 минути."],
      en: ["Brown the mince with the onion in the oil, add the paprika and tomatoes.", "Mix with the diced potatoes, put in a dish and add a little water.", "Bake 40 minutes at 200°C.", "Whisk the eggs, yogurt and flour, pour on top and bake 15 minutes more."],
    },
  },
  {
    id: "lib-kyufteta-pure", meals: MAIN, prepMinutes: 45, difficulty: "moderate", cuisine: "bulgarian", protein: "mince",
    name: { bg: "Кюфтета с картофено пюре", en: "Meatballs with mashed potatoes" },
    ingredients: [["mixed_mince", 150, "g"], ["onions", 40, "g"], ["bread_white", 20, "g"], ["eggs", 0.3, "pc"], ["potatoes", 250, "g"], ["milk", 40, "ml"], ["butter", 10, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Омесете каймата с настъргания лук, накиснатия хляб, яйцето и сол.", "Оформете кюфтета и ги изпечете на тиган или във фурна с олиото.", "Сварете картофите и ги намачкайте с топлото мляко и краве масло."],
      en: ["Knead the mince with the grated onion, soaked bread, egg and salt.", "Shape meatballs and fry or bake them with the oil.", "Boil the potatoes and mash them with warm milk and butter."],
    },
  },
  {
    id: "lib-beef-kyufteta-rice", meals: MAIN, prepMinutes: 40, difficulty: "moderate", cuisine: "bulgarian", protein: "beef",
    name: { bg: "Телешки кюфтета с ориз и доматен сос", en: "Beef meatballs with rice and tomato sauce" },
    ingredients: [["beef_mince", 150, "g"], ["onions", 40, "g"], ["eggs", 0.3, "pc"], ["rice", 70, "g"], ["tomatoes", 100, "g"], ["sunflower_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Омесете каймата с настъргания лук, яйцето и сол и оформете кюфтета.", "Запечете ги в олиото от всички страни.", "Добавете настърганите домати и задушете 15 минути.", "Сварете ориза и сервирайте с кюфтетата и соса."],
      en: ["Knead the mince with the grated onion, egg and salt and shape meatballs.", "Brown them all over in the oil.", "Add the grated tomatoes and simmer 15 minutes.", "Cook the rice and serve with the meatballs and sauce."],
    },
  },
  {
    id: "lib-stuffed-peppers-mince", meals: MAIN, prepMinutes: 70, difficulty: "moderate", cuisine: "bulgarian", protein: "mince",
    name: { bg: "Пълнени чушки с кайма и ориз", en: "Peppers stuffed with mince and rice" },
    ingredients: [["peppers", 250, "g"], ["mixed_mince", 100, "g"], ["rice", 30, "g"], ["onions", 40, "g"], ["tomato_passata", 40, "g"], ["paprika", 2, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете каймата с лука в олиото, добавете ориза и червения пипер.", "Напълнете почистените чушки със сместа.", "Наредете ги в тава, залейте с доматеното пюре и малко вода.", "Печете 45 минути на 190°."],
      en: ["Brown the mince with the onion in the oil, stir in the rice and paprika.", "Fill the cleaned peppers with the mixture.", "Set them in a dish, pour over the passata and a little water.", "Bake 45 minutes at 190°C."],
    },
  },
  {
    id: "lib-spaghetti-bolognese", meals: MAIN, prepMinutes: 35, difficulty: "novice", cuisine: "mediterranean", protein: "beef",
    name: { bg: "Спагети болонезе", en: "Spaghetti bolognese" },
    ingredients: [["pasta", 100, "g"], ["beef_mince", 120, "g"], ["tomato_passata", 100, "g"], ["onions", 40, "g"], ["carrots", 30, "g"], ["garlic", 3, "g"], ["olive_oil", 10, "ml"], ["kashkaval", 20, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете каймата със ситно нарязаните лук, морков и чесън в зехтина.", "Добавете доматеното пюре и задушете 20 минути.", "Сварете пастата и я сервирайте със соса и настърган кашкавал."],
      en: ["Brown the mince with the finely chopped onion, carrot and garlic in the olive oil.", "Add the passata and simmer 20 minutes.", "Boil the pasta and serve with the sauce and grated kashkaval."],
    },
  },

  // ------------------------------------------------------------------------------------------- chicken & turkey
  {
    id: "lib-chicken-rice", meals: MAIN, prepMinutes: 60, difficulty: "novice", cuisine: "bulgarian", protein: "chicken",
    name: { bg: "Пиле с ориз", en: "Chicken with rice" },
    ingredients: [["chicken_legs", 250, "g"], ["rice", 80, "g"], ["onions", 40, "g"], ["carrots", 40, "g"], ["paprika", 2, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете пилешките бутчета 25 минути и запазете бульона.", "Задушете лука и моркова в олиото, добавете ориза и червения пипер.", "Сложете ориза и пилето в тава, залейте с бульон (3 към 1) и печете 30 минути на 200°."],
      en: ["Simmer the chicken legs for 25 minutes and keep the broth.", "Soften the onion and carrot in the oil, stir in the rice and paprika.", "Put the rice and chicken in a dish, add broth (3 parts to 1 of rice) and bake 30 minutes at 200°C."],
    },
  },
  {
    id: "lib-chicken-potatoes-oven", meals: MAIN, prepMinutes: 55, difficulty: "novice", cuisine: "bulgarian", protein: "chicken",
    name: { bg: "Пилешко филе с картофи на фурна", en: "Oven-baked chicken breast with potatoes" },
    ingredients: [["chicken_breast", 150, "g"], ["potatoes", 250, "g"], ["garlic", 4, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 2, "g"], ["black_pepper", 1, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Нарежете картофите на резени и ги разбъркайте с олиото, чесъна, червения пипер и сол.", "Сложете пилешкото филе отгоре и поръсете с черен пипер.", "Печете 40 минути на 200°, като обърнете месото по средата."],
      en: ["Slice the potatoes and toss with the oil, garlic, paprika and salt.", "Lay the chicken on top and season with black pepper.", "Bake 40 minutes at 200°C, turning the chicken halfway."],
    },
  },
  {
    id: "lib-chicken-mushroom-cream", meals: MAIN, prepMinutes: 35, difficulty: "moderate", cuisine: "international", protein: "chicken",
    name: { bg: "Пиле с гъби и сметана с ориз", en: "Chicken with mushrooms and cream, with rice" },
    ingredients: [["chicken_breast", 150, "g"], ["mushrooms", 120, "g"], ["cream", 60, "ml"], ["onions", 30, "g"], ["rice", 60, "g"], ["butter", 5, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете пилешкото на хапки в краве масло, извадете го.", "Задушете лука и гъбите 8 минути.", "Върнете месото, добавете сметаната и гответе 5 минути.", "Сервирайте със сварен ориз."],
      en: ["Brown the chicken pieces in the butter and set aside.", "Cook the onion and mushrooms for 8 minutes.", "Return the chicken, add the cream and simmer 5 minutes.", "Serve with boiled rice."],
    },
  },
  {
    id: "lib-chicken-veg-pan", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "international", protein: "chicken",
    name: { bg: "Пилешко филе със зеленчуци на тиган", en: "Pan-fried chicken with vegetables" },
    ingredients: [["chicken_breast", 180, "g"], ["zucchini", 150, "g"], ["peppers", 100, "g"], ["mushrooms", 80, "g"], ["olive_oil", 15, "ml"], ["garlic", 3, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете пилешкото на ивици в зехтина 6 минути.", "Добавете нарязаните тиквички, чушки, гъби и чесъна.", "Гответе още 8 минути на силен огън и посолете."],
      en: ["Fry the chicken strips in the olive oil for 6 minutes.", "Add the sliced zucchini, peppers, mushrooms and garlic.", "Cook 8 minutes more on high heat and season."],
    },
  },
  {
    id: "lib-turkey-bulgur", meals: MAIN, prepMinutes: 35, difficulty: "novice", cuisine: "mediterranean", protein: "turkey",
    name: { bg: "Пуешко с булгур и зеленчуци", en: "Turkey with bulgur and vegetables" },
    ingredients: [["turkey_breast", 150, "g"], ["bulgur", 70, "g"], ["peppers", 60, "g"], ["zucchini", 80, "g"], ["onions", 30, "g"], ["olive_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете пуешкото на хапки в зехтина.", "Добавете лука, чушката и тиквичката и гответе 5 минути.", "Добавете булгура и двойно количество вода и гответе под капак 15 минути."],
      en: ["Brown the turkey pieces in the olive oil.", "Add the onion, pepper and zucchini and cook 5 minutes.", "Stir in the bulgur with twice its volume of water and cook covered for 15 minutes."],
    },
  },

  // ------------------------------------------------------------------------------------------- pork & beef
  {
    id: "lib-pork-rice", meals: MAIN, prepMinutes: 60, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Свинско с ориз", en: "Pork with rice" },
    ingredients: [["pork_shoulder", 150, "g"], ["rice", 70, "g"], ["onions", 50, "g"], ["peppers", 50, "g"], ["tomato_passata", 30, "g"], ["sunflower_oil", 10, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете свинското на кубчета в олиото, добавете лука и чушката.", "Добавете червения пипер, доматеното пюре и вода и задушете 30 минути.", "Добавете ориза и вода (3 към 1) и печете 25 минути на 200°."],
      en: ["Brown the diced pork in the oil, add the onion and pepper.", "Add the paprika, passata and water and simmer 30 minutes.", "Stir in the rice with water (3 parts to 1) and bake 25 minutes at 200°C."],
    },
  },
  {
    id: "lib-pork-cabbage", meals: MAIN, prepMinutes: 60, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Свинско със зеле", en: "Pork with cabbage" },
    ingredients: [["pork_shoulder", 150, "g"], ["cabbage", 300, "g"], ["onions", 40, "g"], ["paprika", 2, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете свинското на кубчета с лука в олиото.", "Добавете нарязаното зеле, червения пипер и малко вода.", "Задушете под капак 40 минути и посолете."],
      en: ["Brown the diced pork with the onion in the oil.", "Add the shredded cabbage, paprika and a little water.", "Braise covered for 40 minutes and season."],
    },
  },
  {
    id: "lib-kavarma", meals: MAIN, prepMinutes: 45, difficulty: "moderate", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Кавърма", en: "Kavarma (pork and vegetable stew)" },
    ingredients: [["pork_neck", 150, "g"], ["onions", 80, "g"], ["mushrooms", 100, "g"], ["peppers", 60, "g"], ["tomatoes", 80, "g"], ["sunflower_oil", 10, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете месото на хапки в олиото.", "Добавете лука, гъбите и чушките и задушете 10 минути.", "Добавете доматите и червения пипер и гответе още 15 минути."],
      en: ["Brown the meat pieces in the oil.", "Add the onion, mushrooms and peppers and cook 10 minutes.", "Add the tomatoes and paprika and simmer 15 minutes more."],
    },
  },
  {
    id: "lib-pork-chops-salad", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    name: { bg: "Свински пържоли със салата", en: "Pork chops with tomato and cucumber salad" },
    ingredients: [["pork_neck", 180, "g"], ["tomatoes", 150, "g"], ["cucumbers", 120, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"], ["black_pepper", 1, "g"]],
    steps: {
      bg: ["Посолете месото и го изпечете на силно загрят тиган по 5 минути от страна.", "Нарежете доматите и краставицата и ги овкусете с олио и сол.", "Сервирайте пържолите със салатата."],
      en: ["Season the meat and sear it in a hot pan for 5 minutes a side.", "Chop the tomatoes and cucumber and dress with oil and salt.", "Serve the chops with the salad."],
    },
  },
  {
    id: "lib-beef-guvech", meals: MAIN, prepMinutes: 100, difficulty: "moderate", cuisine: "bulgarian", protein: "beef",
    name: { bg: "Телешки гювеч", en: "Beef and vegetable stew" },
    ingredients: [["beef_stew", 150, "g"], ["potatoes", 200, "g"], ["carrots", 60, "g"], ["onions", 50, "g"], ["peppers", 50, "g"], ["tomato_passata", 40, "g"], ["sunflower_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Запържете месото в олиото, добавете вода и задушете 50 минути.", "Добавете лука, моркова, чушката и картофите на едро.", "Добавете доматеното пюре и гответе още 30 минути."],
      en: ["Brown the meat in the oil, add water and simmer 50 minutes.", "Add the onion, carrot, pepper and potatoes in large pieces.", "Add the passata and cook 30 minutes more."],
    },
  },

  // ------------------------------------------------------------------------------------------- fish
  {
    id: "lib-mackerel-potatoes", meals: MAIN, prepMinutes: 50, difficulty: "novice", cuisine: "bulgarian", protein: "fish",
    name: { bg: "Скумрия на фурна с картофи", en: "Oven-baked mackerel with potatoes" },
    ingredients: [["mackerel", 200, "g"], ["potatoes", 250, "g"], ["lemons", 20, "g"], ["sunflower_oil", 15, "ml"], ["garlic", 3, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Наредете картофите на резени в тава, полейте с олио и посолете.", "Сложете почистената скумрия отгоре с чесън и резени лимон.", "Печете 35 минути на 200°."],
      en: ["Lay the sliced potatoes in a dish, drizzle with oil and salt.", "Put the cleaned mackerel on top with garlic and lemon slices.", "Bake 35 minutes at 200°C."],
    },
  },
  {
    id: "lib-hake-oven", meals: MAIN, prepMinutes: 45, difficulty: "novice", cuisine: "mediterranean", protein: "fish",
    name: { bg: "Хек на фурна с картофи и моркови", en: "Baked hake with potatoes and carrots" },
    ingredients: [["hake", 180, "g"], ["potatoes", 250, "g"], ["carrots", 60, "g"], ["lemons", 15, "g"], ["sunflower_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Печете картофите и морковите на резени с олиото 20 минути на 200°.", "Сложете хека отгоре, посолете и добавете лимонов сок.", "Печете още 15 минути."],
      en: ["Roast the sliced potatoes and carrots with the oil for 20 minutes at 200°C.", "Lay the hake on top, season and add lemon juice.", "Bake 15 minutes more."],
    },
  },
  {
    id: "lib-salmon-spinach-rice", meals: MAIN, prepMinutes: 30, difficulty: "moderate", cuisine: "mediterranean", protein: "fish",
    name: { bg: "Сьомга със спанак и ориз", en: "Salmon with spinach and rice" },
    ingredients: [["salmon", 150, "g"], ["frozen_spinach", 120, "g"], ["rice", 60, "g"], ["lemons", 15, "g"], ["olive_oil", 10, "ml"], ["garlic", 3, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете ориза.", "Задушете спанака с чесъна в половината зехтин.", "Изпечете сьомгата в останалия зехтин по 4 минути от страна и полейте с лимонов сок."],
      en: ["Cook the rice.", "Wilt the spinach with the garlic in half the olive oil.", "Pan-fry the salmon in the rest for 4 minutes a side and add lemon juice."],
    },
  },
  {
    id: "lib-salmon-veg", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "mediterranean", protein: "fish",
    name: { bg: "Сьомга с тиквички и чушки", en: "Salmon with zucchini and peppers" },
    ingredients: [["salmon", 160, "g"], ["zucchini", 150, "g"], ["peppers", 80, "g"], ["lemons", 15, "g"], ["olive_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Наредете нарязаните тиквички и чушки в тава с половината зехтин.", "Сложете сьомгата отгоре, посолете и полейте с останалия зехтин.", "Печете 18 минути на 200° и добавете лимонов сок."],
      en: ["Spread the sliced zucchini and peppers in a dish with half the olive oil.", "Lay the salmon on top, season and drizzle with the rest.", "Bake 18 minutes at 200°C and add lemon juice."],
    },
  },
  {
    id: "lib-tuna-pasta", meals: MAIN, prepMinutes: 20, difficulty: "novice", cuisine: "mediterranean", protein: "fish",
    name: { bg: "Паста с риба тон и домати", en: "Pasta with tuna and tomatoes" },
    ingredients: [["pasta", 100, "g"], ["tuna_canned", 80, "g"], ["canned_tomatoes", 120, "g"], ["garlic", 3, "g"], ["olive_oil", 10, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете пастата.", "Задушете чесъна в зехтина, добавете доматите и гответе 10 минути.", "Добавете отцедената риба тон и смесете с пастата."],
      en: ["Boil the pasta.", "Soften the garlic in the olive oil, add the tomatoes and cook 10 minutes.", "Stir in the drained tuna and toss with the pasta."],
    },
  },

  {
    id: "lib-hake-zucchini", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "mediterranean", protein: "fish",
    name: { bg: "Хек с тиквички и чушки на фурна", en: "Baked hake with zucchini and peppers" },
    ingredients: [["hake", 180, "g"], ["zucchini", 150, "g"], ["peppers", 100, "g"], ["olive_oil", 15, "ml"], ["lemons", 15, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Наредете нарязаните тиквички и чушки в тава с половината зехтин.", "Сложете хека отгоре, посолете и полейте с останалия зехтин.", "Печете 20 минути на 200° и добавете лимонов сок."],
      en: ["Spread the sliced zucchini and peppers in a dish with half the olive oil.", "Lay the hake on top, season and drizzle with the rest.", "Bake 20 minutes at 200°C and add lemon juice."],
    },
  },
  {
    id: "lib-tuna-cabbage-salad", meals: MAIN, prepMinutes: 15, difficulty: "novice", cuisine: "international", protein: "fish",
    name: { bg: "Салата от зеле и моркови с риба тон", en: "Cabbage and carrot salad with tuna" },
    ingredients: [["cabbage", 200, "g"], ["carrots", 60, "g"], ["tuna_canned", 80, "g"], ["sunflower_oil", 15, "ml"], ["lemons", 15, "g"], ["salt", 2, "g"]],
    steps: {
      bg: ["Нарежете зелето на тънко, посолете го и го омачкайте с ръце.", "Настържете моркова и добавете отцедената риба тон.", "Овкусете с олиото и лимонов сок."],
      en: ["Shred the cabbage finely, salt it and squeeze it with your hands.", "Grate in the carrot and add the drained tuna.", "Dress with the oil and lemon juice."],
    },
  },
  {
    id: "lib-leeks-rice", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Праз с ориз", en: "Leeks with rice" },
    ingredients: [["leeks", 250, "g"], ["rice", 60, "g"], ["carrots", 40, "g"], ["tomato_passata", 30, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Нарежете праза на колелца и го задушете с моркова в олиото 10 минути.", "Добавете ориза, червения пипер, доматеното пюре и вода (3 към 1).", "Гответе под капак 20 минути на слаб огън."],
      en: ["Slice the leeks into rings and soften them with the carrot in the oil for 10 minutes.", "Add the rice, paprika, passata and water (3 parts to 1).", "Cook covered on low heat for 20 minutes."],
    },
  },

  {
    id: "lib-baked-macaroni", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Макарони на фурна със сирене", en: "Baked macaroni with white cheese" },
    ingredients: [["pasta", 100, "g"], ["eggs", 1, "pc"], ["yogurt", 100, "g"], ["white_cheese", 50, "g"], ["butter", 10, "g"]],
    steps: {
      bg: ["Сварете макароните и ги отцедете.", "Смесете ги с натрошеното сирене и маслото и ги сложете в тава.", "Разбийте яйцето с киселото мляко, залейте и печете 25 минути на 200°."],
      en: ["Boil the pasta and drain it.", "Mix it with the white cheese, broken up, and the butter and put it in a baking dish.", "Beat the egg with the yogurt, pour it over and bake 25 minutes at 200°C."],
    },
  },
  {
    id: "lib-peas-eggs", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Грах с яйца", en: "Peas with eggs" },
    ingredients: [["frozen_peas", 250, "g"], ["eggs", 2, "pc"], ["onions", 40, "g"], ["butter", 15, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете нарязания лук в маслото 5 минути.", "Добавете граха и малко вода и гответе 10 минути под капак.", "Счупете яйцата отгоре, посолете и гответе още 5 минути."],
      en: ["Soften the chopped onion in the butter for 5 minutes.", "Add the peas and a splash of water and cook covered for 10 minutes.", "Crack the eggs on top, season and cook 5 minutes more."],
    },
  },
  {
    id: "lib-chicken-rice-pan", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "international", protein: "chicken",
    name: { bg: "Пилешко филе с ориз", en: "Chicken breast with rice" },
    ingredients: [["chicken_breast", 150, "g"], ["rice", 70, "g"], ["sunflower_oil", 10, "ml"], ["black_pepper", 1, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете ориза в двойно количество подсолена вода 15 минути.", "Нарежете пилешкото на ивици, посолете и поръсете с черен пипер.", "Запържете месото в олиото 8 минути и сервирайте с ориза."],
      en: ["Simmer the rice in twice its volume of salted water for 15 minutes.", "Cut the chicken into strips and season with salt and black pepper.", "Fry the chicken in the oil for 8 minutes and serve with the rice."],
    },
  },
  {
    id: "lib-bean-stew", meals: MAIN, prepMinutes: 90, difficulty: "novice", cuisine: "bulgarian", protein: "legumes",
    name: { bg: "Боб яхния", en: "Bean stew" },
    ingredients: [["dry_beans", 90, "g"], ["canned_tomatoes", 100, "g"], ["onions", 50, "g"], ["sunflower_oil", 15, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Накиснете боба вечерта и го сварете в прясна вода около час.", "Задушете лука в олиото, добавете червения пипер и доматите.", "Добавете отцедения боб с малко от водата му и гответе 15 минути до гъст сос."],
      en: ["Soak the beans overnight and simmer in fresh water for about an hour.", "Soften the onion in the oil, add the paprika and tomatoes.", "Add the drained beans with a little of their water and simmer 15 minutes until thick."],
    },
  },

  // ------------------------------------------------------------------------------------------- vegetarian & vegan
  {
    id: "lib-stuffed-peppers-rice", meals: MAIN, prepMinutes: 65, difficulty: "moderate", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Постни пълнени чушки с ориз", en: "Peppers stuffed with rice and vegetables" },
    ingredients: [["peppers", 250, "g"], ["rice", 60, "g"], ["onions", 50, "g"], ["carrots", 40, "g"], ["tomato_passata", 40, "g"], ["paprika", 2, "g"], ["sunflower_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука и настъргания морков в олиото, добавете ориза и червения пипер.", "Напълнете почистените чушки със сместа.", "Наредете ги в тава, залейте с доматеното пюре и вода и печете 45 минути на 190°."],
      en: ["Soften the onion and grated carrot in the oil, stir in the rice and paprika.", "Fill the cleaned peppers with the mixture.", "Set them in a dish, add the passata and water and bake 45 minutes at 190°C."],
    },
  },
  {
    id: "lib-cabbage-rice", meals: MAIN, prepMinutes: 50, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Зеле с ориз", en: "Cabbage with rice" },
    ingredients: [["cabbage", 300, "g"], ["rice", 60, "g"], ["onions", 40, "g"], ["tomato_passata", 30, "g"], ["paprika", 2, "g"], ["sunflower_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука и нарязаното зеле в олиото 15 минути.", "Добавете ориза, червения пипер, доматеното пюре и вода.", "Печете 25 минути на 200°."],
      en: ["Cook the onion and shredded cabbage in the oil for 15 minutes.", "Add the rice, paprika, passata and water.", "Bake 25 minutes at 200°C."],
    },
  },
  {
    id: "lib-spinach-rice", meals: MAIN, prepMinutes: 35, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Спанак с ориз", en: "Spinach with rice" },
    ingredients: [["frozen_spinach", 250, "g"], ["rice", 60, "g"], ["onions", 40, "g"], ["sunflower_oil", 15, "ml"], ["lemons", 10, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука в олиото, добавете ориза и го запържете минута.", "Добавете вода и варете 10 минути.", "Добавете спанака и гответе още 10 минути. Подкиселете с лимонов сок."],
      en: ["Soften the onion in the oil, add the rice and fry it for a minute.", "Add water and simmer 10 minutes.", "Add the spinach and cook 10 minutes more. Finish with lemon juice."],
    },
  },
  {
    id: "lib-veg-guvech", meals: MAIN, prepMinutes: 60, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Зеленчуков гювеч", en: "Vegetable guvech (oven stew)" },
    ingredients: [["potatoes", 200, "g"], ["zucchini", 120, "g"], ["peppers", 100, "g"], ["tomatoes", 120, "g"], ["onions", 50, "g"], ["sunflower_oil", 20, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Нарежете всички зеленчуци на едро и ги сложете в тава.", "Разбъркайте с олиото, червения пипер, сол и малко вода.", "Печете 50 минути на 200°, като бъркате веднъж."],
      en: ["Cut all the vegetables into chunks and put them in a dish.", "Toss with the oil, paprika, salt and a little water.", "Bake 50 minutes at 200°C, stirring once."],
    },
  },
  {
    id: "lib-potato-stew", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    name: { bg: "Картофена яхния", en: "Potato stew" },
    ingredients: [["potatoes", 300, "g"], ["onions", 60, "g"], ["carrots", 50, "g"], ["tomato_passata", 40, "g"], ["paprika", 2, "g"], ["sunflower_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука и моркова в олиото.", "Добавете картофите на кубчета, червения пипер и доматеното пюре.", "Залейте с вода и варете 25 минути до гъст сос."],
      en: ["Soften the onion and carrot in the oil.", "Add the diced potatoes, paprika and passata.", "Cover with water and simmer 25 minutes until the sauce thickens."],
    },
  },
  {
    id: "lib-chickpea-stew", meals: MAIN, prepMinutes: 40, difficulty: "novice", cuisine: "mediterranean", protein: "legumes",
    name: { bg: "Яхния от нахут", en: "Chickpea stew" },
    ingredients: [["chickpeas", 80, "g"], ["onions", 50, "g"], ["canned_tomatoes", 120, "g"], ["carrots", 40, "g"], ["garlic", 3, "g"], ["olive_oil", 15, "ml"], ["paprika", 2, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Накиснете нахута вечерта и го сварете около час.", "Задушете лука, моркова и чесъна в зехтина.", "Добавете доматите, червения пипер и нахута и гответе 15 минути."],
      en: ["Soak the chickpeas overnight and simmer for about an hour.", "Soften the onion, carrot and garlic in the olive oil.", "Add the tomatoes, paprika and chickpeas and simmer 15 minutes."],
    },
  },
  {
    id: "lib-tofu-rice-veg", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "asian", protein: "tofu",
    name: { bg: "Тофу с ориз и зеленчуци", en: "Tofu with rice and vegetables" },
    ingredients: [["tofu", 150, "g"], ["rice", 70, "g"], ["frozen_mixed_veg", 150, "g"], ["garlic", 3, "g"], ["sunflower_oil", 15, "ml"], ["salt", 2, "g"]],
    steps: {
      bg: ["Сварете ориза.", "Запържете тофуто на кубчета в олиото до златисто.", "Добавете зеленчуците и чесъна, гответе 6 минути на силен огън и смесете с ориза."],
      en: ["Cook the rice.", "Fry the diced tofu in the oil until golden.", "Add the vegetables and garlic, stir-fry 6 minutes and toss with the rice."],
    },
  },
  {
    id: "lib-tomato-veg-pasta", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "mediterranean", protein: "veg",
    name: { bg: "Паста с доматен сос и тиквички", en: "Pasta with tomato sauce and zucchini" },
    ingredients: [["pasta", 100, "g"], ["canned_tomatoes", 150, "g"], ["zucchini", 100, "g"], ["onions", 40, "g"], ["garlic", 3, "g"], ["olive_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете пастата.", "Задушете лука, чесъна и тиквичката в зехтина.", "Добавете доматите, гответе 10 минути и смесете с пастата."],
      en: ["Boil the pasta.", "Soften the onion, garlic and zucchini in the olive oil.", "Add the tomatoes, simmer 10 minutes and toss with the pasta."],
    },
  },
  {
    id: "lib-rice-peas-carrots", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "international", protein: "veg",
    name: { bg: "Ориз с грах и моркови", en: "Rice with peas and carrots" },
    ingredients: [["rice", 80, "g"], ["frozen_peas", 100, "g"], ["carrots", 50, "g"], ["onions", 30, "g"], ["sunflower_oil", 15, "ml"], ["salt", 3, "g"]],
    steps: {
      bg: ["Задушете лука и моркова в олиото.", "Добавете ориза и двойно количество вода.", "След 10 минути добавете граха и гответе още 8 минути."],
      en: ["Soften the onion and carrot in the oil.", "Add the rice and twice its volume of water.", "After 10 minutes add the peas and cook 8 minutes more."],
    },
  },
  {
    id: "lib-potato-omelette", meals: MAIN, prepMinutes: 25, difficulty: "novice", cuisine: "international", protein: "eggs",
    name: { bg: "Омлет с картофи и сирене", en: "Potato omelette with white cheese" },
    ingredients: [["eggs", 2, "pc"], ["potatoes", 150, "g"], ["onions", 30, "g"], ["white_cheese", 30, "g"], ["sunflower_oil", 15, "ml"]],
    steps: {
      bg: ["Изпържете картофите на тънки резени с лука в олиото до меко.", "Разбийте яйцата със сиренето и залейте картофите.", "Гответе под капак на слаб огън 6 минути."],
      en: ["Fry the thinly sliced potatoes with the onion in the oil until tender.", "Beat the eggs with the white cheese and pour over the potatoes.", "Cook covered on low heat for 6 minutes."],
    },
  },
  {
    id: "lib-shopska-salad", meals: MAIN, prepMinutes: 15, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Шопска салата с яйце", en: "Shopska salad with egg" },
    ingredients: [["tomatoes", 150, "g"], ["cucumbers", 100, "g"], ["peppers", 60, "g"], ["onions", 30, "g"], ["white_cheese", 60, "g"], ["eggs", 1, "pc"], ["sunflower_oil", 10, "ml"], ["salt", 2, "g"]],
    steps: {
      bg: ["Сварете яйцето 9 минути.", "Нарежете доматите, краставицата, чушката и лука и ги овкусете с олио и сол.", "Настържете сиренето отгоре и добавете нарязаното яйце."],
      en: ["Boil the egg for 9 minutes.", "Chop the tomatoes, cucumber, pepper and onion and dress with oil and salt.", "Grate the white cheese over the top and add the sliced egg."],
    },
  },
  {
    id: "lib-zucchini-yogurt", meals: MAIN, prepMinutes: 30, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Пържени тиквички с млечен сос и картофи", en: "Fried zucchini with garlic yogurt and potatoes" },
    ingredients: [["zucchini", 200, "g"], ["flour", 20, "g"], ["sunflower_oil", 25, "ml"], ["yogurt", 120, "g"], ["garlic", 4, "g"], ["potatoes", 150, "g"], ["salt", 3, "g"]],
    steps: {
      bg: ["Сварете картофите.", "Нарежете тиквичките на кръгчета, посолете, оваляйте в брашно и изпържете в олиото.", "Смесете киселото мляко с чесъна и сервирайте всичко заедно."],
      en: ["Boil the potatoes.", "Slice the zucchini into rounds, salt, dust with flour and fry in the oil.", "Mix the yogurt with the garlic and serve everything together."],
    },
  },
  { id: "lib-oats-apple-walnuts", meals: ["breakfast", "snack"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg", name: { bg: "Овесени ядки с ябълка и орехи", en: "Oats with apple and walnuts" }, ingredients: [["oats", 65, "g"], ["apples", 120, "g"], ["walnuts", 20, "g"]], steps: { bg: ["Сварете овесените ядки във вода. Добавете нарязания плод и орехи."], en: ["Cook oats in water. Add chopped fruit and walnuts."] } },
  { id: "lib-oats-banana-walnuts", meals: ["breakfast", "snack"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg", name: { bg: "Овесени ядки с банан и орехи", en: "Oats with banana and walnuts" }, ingredients: [["oats", 65, "g"], ["bananas", 110, "g"], ["walnuts", 20, "g"]], steps: { bg: ["Сварете овесените ядки във вода. Добавете нарязания плод и орехи."], en: ["Cook oats in water. Add chopped fruit and walnuts."] } },
  { id: "lib-oats-banana-honey", meals: ["breakfast", "snack"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg", name: { bg: "Овесени ядки с банан и мед", en: "Oats with banana and honey" }, ingredients: [["oats", 65, "g"], ["bananas", 110, "g"], ["honey", 20, "g"]], steps: { bg: ["Сварете овесените ядки във вода. Добавете нарязания плод и мед."], en: ["Cook oats in water. Add chopped fruit and honey."] } },
  { id: "lib-oats-orange-walnuts", meals: ["breakfast", "snack"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg", name: { bg: "Овесени ядки с портокал и орехи", en: "Oats with orange and walnuts" }, ingredients: [["oats", 65, "g"], ["oranges", 130, "g"], ["walnuts", 20, "g"]], steps: { bg: ["Сварете овесените ядки във вода. Добавете нарязания плод и орехи."], en: ["Cook oats in water. Add chopped fruit and walnuts."] } },
  { id: "lib-oats-orange-honey", meals: ["breakfast", "snack"], prepMinutes: 10, difficulty: "novice", cuisine: "international", protein: "veg", name: { bg: "Овесени ядки с портокал и мед", en: "Oats with orange and honey" }, ingredients: [["oats", 65, "g"], ["oranges", 130, "g"], ["honey", 20, "g"]], steps: { bg: ["Сварете овесените ядки във вода. Добавете нарязания плод и мед."], en: ["Cook oats in water. Add chopped fruit and honey."] } },
];

/** Ingredients a recipe can do without when no chosen store sells them: the household is told to use its own. */
export const OPTIONAL = new Set(["salt", "black_pepper", "paprika", "garlic", "onions", "lemons", "vinegar", "baking_powder",
  "sunflower_oil", "olive_oil"]);

/** Close stand-ins, in order of preference, used only when the written ingredient is not on sale. */
export const SUBSTITUTES: Record<string, string[]> = {
  sunflower_oil: ["olive_oil"],
  olive_oil: ["sunflower_oil"],
  tomato_passata: ["canned_tomatoes", "tomatoes"],
  canned_tomatoes: ["tomato_passata", "tomatoes"],
  frozen_spinach: ["spinach"],
  spinach: ["frozen_spinach"],
  bread_white: ["bread_wholegrain"],
  bread_wholegrain: ["bread_white"],
};
