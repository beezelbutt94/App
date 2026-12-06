import type { LibraryRecipe } from "./recipes.js";

export const PANCAKE_RECIPES: LibraryRecipe[] = [
  {
    id: "lib-bg-pancake-rhodope-sirene", wholeEggPerServing: true, cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Родопски катми с мая и сирене", en: "Rhodope yeast pancakes with white cheese" },
    meals: ["breakfast"], prepMinutes: 55, difficulty: "moderate",
    culinaryReference: "https://www.bonapeti.bg/recepti/rodopski-katmi1/",
    ingredients: [["flour", 70, "g"], ["dry_yeast", 2, "g"], ["yogurt", 40, "g"], ["eggs", 1, "pc"],
      ["white_cheese", 35, "g"], ["butter", 5, "g"], ["salt", 0.5, "g"]],
    steps: {
      bg: [
        "Разбъркайте брашното и сухата мая с по 85 мл хладка вода на 100 г брашно. Покрийте и оставете на топло около 30 минути, докато се покажат мехурчета.",
        "Разбийте яйцето с киселото мляко и солта. Прибавете ги към втасалата смес и разбъркайте до гъста каша, която се стича от черпака.",
        "Намажете тежък тиган с малко от маслото. Изпечете катмите на умерен огън, като обръщате всяка, когато повърхността стане на дупчици. Намажете с останалото масло и сгънете около натрошеното сирене.",
      ],
      en: [
        "Mix the flour and dry yeast with 85 ml of lukewarm water per 100 g of flour. Cover and leave somewhere warm for about 30 minutes, until bubbles appear.",
        "Beat the egg, yogurt and salt together. Stir into the risen batter until thick enough to pour slowly from a ladle.",
        "Butter a heavy pan lightly. Cook each pancake over medium heat, turning when holes open across the top. Brush with the remaining butter and fold around the crumbled white cheese.",
      ],
    },
  },
  {
    id: "lib-bg-pancake-marudnitsi", wholeEggPerServing: true, cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Марудници с кисело мляко", en: "Marudnitsi (Rhodope yogurt griddle cakes)" },
    meals: ["breakfast"], prepMinutes: 20, difficulty: "novice",
    culinaryReference: "https://chernomorie-bg.com/post/kak-da-si-prigotvim-rodopski-palachinki-marudnici-4433",
    ingredients: [["yogurt", 100, "g"], ["flour", 50, "g"], ["eggs", 1, "pc"], ["milk", 25, "ml"],
      ["butter", 10, "g"], ["baking_powder", 2, "g"], ["sugar", 1, "g"], ["salt", 0.5, "g"]],
    steps: {
      bg: [
        "Разтопете половината масло и го оставете да се охлади леко. Разбъркайте го с яйцето, киселото и прясното мляко.",
        "Смесете брашното с бакпулвера, солта и захарта. Прибавете ги към млечната смес и бъркайте само докато брашното се поеме.",
        "Намажете тиган с останалото масло на части. Сипвайте тестото на малки кръгове, без да го разливате като тънка палачинка. Печете на умерен огън по 2–3 минути от всяка страна, докато средата стегне.",
      ],
      en: [
        "Melt half the butter and let it cool slightly. Whisk it with the egg, yogurt and milk.",
        "Mix the flour, baking powder, salt and sugar. Fold into the wet ingredients just until you can no longer see dry flour.",
        "Use the remaining butter to grease the pan between batches. Spoon in small rounds, leaving them thick. Cook over medium heat for 2–3 minutes per side, until the centres set.",
      ],
    },
  },
  {
    id: "lib-bg-pancake-thracian-chicken", cuisine: "bulgarian", protein: "chicken",
    name: { bg: "Тракийски катми с пилешка яхния", en: "Thracian griddle pancakes with chicken and onion stew" },
    meals: ["lunch", "dinner"], prepMinutes: 45, difficulty: "moderate",
    culinaryReference: "https://kulinar.ibl.bas.bg/pishman-pishmankoj/",
    ingredients: [["flour", 65, "g"], ["chicken_breast", 120, "g"], ["onions", 90, "g"],
      ["sunflower_oil", 8, "ml"], ["paprika", 1.5, "g"], ["salt", 1, "g"]],
    steps: {
      bg: [
        "Разбийте брашното с половината сол и по 215 мл вода на 100 г брашно. В леко намаслен тиган изпечете тънки катми от двете страни. Наредете ги една върху друга и покрийте.",
        "В останалото олио задушете нарязания лук. Прибавете пилешкото на малки хапки и разбъркайте, докато се зачерви. Дръпнете от огъня, добавете червения пипер и останалата сол.",
        "Налейте гореща вода, колкото да покрие месото. Върнете на котлона и оставете да къкри около 15 минути, докато пилето се сготви. Нарежете катмите на триъгълници и ги залейте с горещата яхния.",
      ],
      en: [
        "Whisk the flour with half the salt and 215 ml of water per 100 g of flour. Cook thin pancakes on both sides in a lightly oiled pan. Stack and cover them.",
        "Soften the sliced onion in the remaining oil. Add the chicken in bite-sized pieces and turn until browned. Take the pan off the heat and stir in the paprika and remaining salt.",
        "Add enough hot water to cover the meat. Return to the heat and simmer for about 15 minutes until the chicken is cooked through. Cut the stacked pancakes into wedges and ladle the hot stew over them.",
      ],
    },
  },
  {
    id: "lib-bg-pancake-zucchini-pepper", wholeEggPerServing: true, cuisine: "bulgarian", protein: "dairy",
    name: { bg: "Палачинки от тиквички с печена чушка и сирене", en: "Courgette pancakes with roasted pepper and white cheese" },
    meals: ["lunch", "dinner"], prepMinutes: 35, difficulty: "moderate",
    culinaryReference: "https://www.bonapeti.bg/recepti/palachinki-s-tikvichki/",
    ingredients: [["zucchini", 160, "g"], ["peppers", 70, "g"], ["white_cheese", 40, "g"], ["eggs", 1, "pc"],
      ["flour", 35, "g"], ["onions", 15, "g"], ["baking_powder", 1, "g"], ["sunflower_oil", 7, "ml"]],
    steps: {
      bg: [
        "Разполовете чушката и отстранете семките. Запечете я с кожата нагоре под грила на фурната, докато се надигне на мехури. Покрийте за 5 минути, обелете и нарежете на ивици.",
        "Настържете тиквичката и лука, изстискайте излишния сок и разбъркайте с яйцето, брашното и бакпулвера.",
        "Намазвайте тигана с олио и разстилайте сместа на тънки кръгове. Изпечете от двете страни до златисто. Върху всеки кръг сложете чушка и натрошено сирене и прегънете още топъл.",
      ],
      en: [
        "Halve and deseed the pepper. Grill skin-side up until blistered. Cover for 5 minutes, then peel and slice into strips.",
        "Grate the courgette and onion, squeeze out excess liquid and mix with the egg, flour and baking powder.",
        "Oil the pan lightly for each batch. Spread the batter into thin rounds and cook until golden on both sides. Fold each warm pancake around strips of pepper and crumbled white cheese.",
      ],
    },
  },
  {
    id: "lib-bg-pancake-pumpkin-walnut", wholeEggPerServing: true, cuisine: "bulgarian", protein: "eggs",
    name: { bg: "Тиквени палачинки с орехова плънка", en: "Pumpkin pancakes with a walnut filling" },
    meals: ["breakfast"], prepMinutes: 35, difficulty: "moderate",
    culinaryReference: "https://www.bonapeti.bg/recepti/tikveni-palachinki/",
    ingredients: [["pumpkin", 95, "g"], ["flour", 55, "g"], ["eggs", 1, "pc"], ["milk", 50, "ml"],
      ["baking_powder", 1.5, "g"], ["sunflower_oil", 5, "ml"], ["walnuts", 15, "g"], ["honey", 8, "g"]],
    steps: {
      bg: [
        "Нарежете обелената тиква на малки кубчета и я задушете с малко вода под капак около 12 минути. Отцедете, намачкайте и оставете да поизстине.",
        "Разбийте яйцето с тиквата и млякото. Прибавете брашното и бакпулвера и разбъркайте. Изпечете малки палачинки в леко намазан с олио тиган на умерен огън, докато стегнат от двете страни.",
        "Счукайте орехите, разбъркайте ги с меда и разпределете върху топлите палачинки. Навийте, докато са още меки.",
      ],
      en: [
        "Dice the peeled pumpkin and cook it covered with a splash of water for about 12 minutes. Drain, mash and allow to cool slightly.",
        "Beat the egg with the pumpkin and milk, then stir in the flour and baking powder. Cook small rounds over medium heat in a lightly oiled pan until set on both sides.",
        "Crush the walnuts, mix with the honey and spread the filling over the warm pancakes. Roll while still pliable.",
      ],
    },
  },
  {
    id: "lib-bg-pancake-baked-mushroom-mince", wholeEggPerServing: true, cuisine: "bulgarian", protein: "mince",
    name: { bg: "Палачинка на фурна с кайма и гъби", en: "Oven pancake with mushrooms and mince" },
    meals: ["lunch", "dinner"], prepMinutes: 40, difficulty: "moderate",
    culinaryReference: "https://www.bonapeti.bg/recepti/palachinka-s-kayma-na-furna/",
    ingredients: [["eggs", 1, "pc"], ["flour", 36, "g"], ["milk", 125, "ml"], ["butter", 9, "g"],
      ["mixed_mince", 75, "g"], ["mushrooms", 90, "g"], ["kashkaval", 20, "g"], ["black_pepper", 0.3, "g"]],
    steps: {
      bg: [
        "Загрейте фурната до 200 °C. Разбийте яйцето с две трети от млякото и три четвърти от брашното. Намажете малка метална тавичка с половината масло. Сипете сместа на тънък слой и печете 15–20 минути, докато краищата се повдигнат.",
        "В тиган запечете ситно нарязаните гъби, докато водата се изпари. Добавете каймата и черния пипер и гответе, като раздробявате каймата, докато се сготви напълно.",
        "В малка касерола загрейте останалите масло и брашно за минута. Разредете с останалото мляко и бъркайте, докато сосът се сгъсти. Смесете с плънката, сложете в средата на палачинката, прегънете краищата и поръсете с настърган кашкавал.",
      ],
      en: [
        "Heat the oven to 200°C. Beat the egg with two thirds of the milk and three quarters of the flour. Butter a small metal baking dish with half the butter. Pour in a thin layer of batter and bake for 15–20 minutes until the edges lift.",
        "Fry the finely chopped mushrooms in a pan until their moisture evaporates. Add the mince and pepper, breaking up the meat as you cook it through.",
        "Heat the remaining butter and flour together for a minute. Whisk in the remaining milk and stir until thickened. Mix with the filling, spoon down the centre of the pancake, fold the sides in and grate the kashkaval over the top.",
      ],
    },
  },
];
