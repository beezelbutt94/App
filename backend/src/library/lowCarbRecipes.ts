import type { LibraryRecipe } from "./recipes.js";

/** Additional low-starch mains: real catalogue foods, enough energy, no invented GI or clinical claims. */
export const LOW_CARB_RECIPES: LibraryRecipe[] = [
  {
    id: "lib-hake-spinach-lemon", name: {bg: "Хек със спанак и лимон", en: "Hake with spinach and lemon"},
    meals: ["lunch", "dinner"], prepMinutes: 30, difficulty: "novice", cuisine: "mediterranean", protein: "fish",
    ingredients: [["hake", 300, "g"], ["frozen_spinach", 200, "g"], ["olive_oil", 35, "ml"],
      ["lemons", 10, "g"], ["garlic", 2, "g"], ["salt", 1, "g"]],
    steps: {
      bg: ["Размразете хека в хладилник според опаковката, подсушете и проверете за кости.",
        "Загрейте фурната до 190°C. Сложете рибата в съд с половината зехтин и лимона и печете около 20 минути, докато е напълно сготвена в средата.",
        "Задушете спанака с чесъна и останалия зехтин около 8 минути, докато е горещ и излишната вода се изпари.",
        "Разпределете спанака и хека и добавете солта накрая; за малко дете отделете порция преди осоляване и проверете отново за кости."],
      en: ["Thaw the hake in the refrigerator following its package instructions, pat dry and check for bones.",
        "Heat the oven to 190°C. Put the fish in a dish with half the olive oil and the lemon; bake about 20 minutes until fully cooked in the centre.",
        "Cook the spinach with the garlic and remaining olive oil for about 8 minutes until hot and excess water has evaporated.",
        "Serve the spinach and hake and add the salt last; set aside a young child's portion before salting and check again for bones."],
    },
  },
  {
    id: "lib-tofu-spinach-zucchini", name: {bg: "Тофу със спанак и тиквички", en: "Tofu with spinach and zucchini"},
    meals: ["lunch", "dinner"], prepMinutes: 25, difficulty: "novice", cuisine: "international", protein: "tofu",
    ingredients: [["tofu", 250, "g"], ["frozen_spinach", 150, "g"], ["zucchini", 150, "g"],
      ["olive_oil", 25, "ml"], ["garlic", 2, "g"], ["salt", 1, "g"]],
    steps: {
      bg: ["Подсушете тофуто и го нарежете на хапки; нарежете тиквичките и чесъна.",
        "Загрейте половината зехтин в широк тиган и запечете тофуто около 7 минути, като го обръщате.",
        "Добавете тиквичките, чесъна, спанака и останалия зехтин. Гответе още 10–12 минути, докато зеленчуците са меки и сместа е гореща.",
        "Добавете солта накрая; за малко дете отделете порция преди осоляване и нарежете меките хапки подходящо."],
      en: ["Pat the tofu dry and cut into bites; slice the zucchini and garlic.",
        "Heat half the olive oil in a wide pan and brown the tofu for about 7 minutes, turning it.",
        "Add the zucchini, garlic, spinach and remaining olive oil. Cook for another 10–12 minutes until the vegetables are tender and everything is hot.",
        "Add the salt last; set aside a young child's portion before salting and cut the soft bites appropriately."],
    },
  },
];
