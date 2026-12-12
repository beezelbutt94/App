import type { LibraryRecipe } from "./recipes.js";

/** Original adult portions and bilingual methods, with a reference for each dish. */
export const REGIONAL_MAINS: LibraryRecipe[] = [
  {
    id: "lib-bg-main-patatnik",
    name: { bg: "Пататник на тиган със сирене", en: "Rhodope potato patatnik with white cheese" },
    meals: ["lunch", "dinner"], prepMinutes: 55, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    // The Bon Apeti version from Pavelsko uses boiled, grated potatoes and no pastry.
    culinaryReference: "https://www.bonapeti.bg/recepti/patatnik2/",
    ingredients: [
      ["potatoes", 225, "g"], ["white_cheese", 45, "g"], ["eggs", 1, "pc"],
      ["butter", 5, "g"], ["sunflower_oil", 4, "ml"], ["black_pepper", 0.5, "g"],
    ],
    steps: {
      bg: [
        "Нарежете по-едрите картофи на две и ги сварете с кората. След около 20 минути проверете с нож. Щом преминава лесно, отцедете картофите и ги оставете да поизстинат.",
        "Обелете и настържете картофите на едро. Разбъркайте с яйцето, натрошеното сирене и черния пипер, като запазите част от картофените стърготини цели.",
        "Загрейте олиото в тиган с незалепващо покритие. Разстелете сместа на пласт до 2 см и притиснете с шпатула. За повече порции работете на части. Гответе на умерено слаб огън под капак 8–10 минути, докато долната страна стане златиста.",
        "Обърнете с помощта на плоска чиния. Пуснете кравето масло в тигана и върнете пататника, за да се запече и отдолу. Гответе още 6–8 минути, докато и средата стегне. Нарежете на триъгълници.",
      ],
      en: [
        "Halve any large potatoes and boil them in their skins. After about 20 minutes, try the thickest piece with a knife. When it slips through easily, drain and let the potatoes cool enough to handle.",
        "Peel and coarsely grate the potatoes. Fold in the egg, small pieces of white cheese and the black pepper, keeping some of the potato shreds intact.",
        "Heat the oil in a non-stick frying pan. Press the mixture into a layer no thicker than 2 cm, working in batches for several servings. Cover and cook over medium-low heat for 8–10 minutes, until a crust forms underneath.",
        "Invert onto a flat plate. Melt the butter in the pan and slide the patatnik back in with its cooked side up. Cook for another 6–8 minutes until the centre is set, then cut into wedges.",
      ],
    },
  },
  {
    id: "lib-bg-main-stefani-roll", wholeEggPerServing: true,
    name: { bg: "Руло „Стефани“ с морков и кисела краставичка", en: "Stefani meatloaf with carrot, egg and gherkin" },
    meals: ["lunch", "dinner"], prepMinutes: 65, difficulty: "novice", cuisine: "bulgarian", protein: "mince",
    // Bon Apeti, "Руло Стефани".
    culinaryReference: "https://www.bonapeti.bg/recepti/rulo-stefani/",
    ingredients: [
      ["mixed_mince", 130, "g"], ["eggs", 1, "pc"], ["carrots", 35, "g"], ["pickles", 25, "g"],
      ["bread_white", 25, "g"], ["onions", 25, "g"], ["black_pepper", 0.5, "g"],
    ],
    steps: {
      bg: [
        "Сварете яйцето за 10 минути от завирането и го охладете. Нарежете моркова на пръчици и ги сварете отделно, докато започнат да омекват. Отцедете ги и нарежете киселата краставичка на подобни пръчици.",
        "Загрейте фурната на 190 °C. Раздробете хляба, намокрете го леко и го омесете с каймата, ситно нарязания лук и черния пипер, докато сместа започне да се слепва.",
        "За всяка порция оформете от каймата правоъгълник върху хартия за печене. Подредете по средата четвъртинки обелено яйце, морков и краставичка. С хартията повдигнете краищата на каймата, съединете ги и затворете двата края. Сложете малките рула в тава със съединението отдолу.",
        "Печете около 30 минути. Проверете най-дебелата част с кухненски термометър и допечете, ако е необходимо, до поне 74 °C в средата. Оставете рулата за 5 минути преди разрязване.",
      ],
      en: [
        "Hard-boil the egg for 10 minutes from the boil, then cool it. Cut the carrot into batons and boil them separately until just tender. Drain and cut the gherkin into matching strips.",
        "Heat the oven to 190°C. Tear the bread into crumbs and dampen them lightly. Knead into the mince with the finely chopped onion and black pepper until the meat holds together.",
        "Pat the mince into a rectangle on baking paper for each serving. Lay the peeled, quartered egg, carrot and gherkin down the middle. Lift the paper to bring the meat over the filling, then pinch the seam and both ends closed. Place each small loaf seam-side down in a baking dish.",
        "Roast for about 30 minutes. Test the thickest part with a food thermometer and continue roasting if needed until the centre reaches at least 74°C. Rest for 5 minutes before cutting.",
      ],
    },
  },
  {
    id: "lib-bg-main-lentil-kyufteta",
    name: { bg: "Постни кюфтета от леща с овесени ядки", en: "Baked lentil kyufteta with oats" },
    meals: ["lunch", "dinner"], prepMinutes: 75, difficulty: "novice", cuisine: "bulgarian", protein: "legumes",
    // Ivan Zvezdev, "Кюфтета от леща".
    culinaryReference: "https://zvezdev.com/рецепта/Кюфтета-от-леща",
    ingredients: [
      ["lentils", 70, "g"], ["oats", 20, "g"], ["carrots", 45, "g"], ["onions", 35, "g"],
      ["paprika", 1, "g"], ["sunflower_oil", 5, "ml"], ["tomatoes", 80, "g"],
    ],
    steps: {
      bg: [
        "Промийте сухата леща. Сложете я в тенджера със ситно нарязания лук и морков. Покрийте с вода, кипнете и варете на слаб огън 25–35 минути, докато зрънцата лесно се смачкват. Отцедете добре.",
        "Смелете овесените ядки. Намачкайте половината леща и зеленчуци и ги смесете с останалите, червения пипер и смлените овесени ядки. Изчакайте 10 минути, за да се стегне сместа.",
        "Загрейте фурната на 210 °C. С влажни ръце оформете от сместа плоски кюфтета с дебелина около 1,5 см. Подредете ги върху хартия за печене и разнесете олиото от двете им страни.",
        "Печете 20–25 минути, като обърнете кюфтетата, след като отдолу се образува коричка. Оставете ги да стегнат за кратко върху тавата и поднесете с нарязания домат.",
      ],
      en: [
        "Rinse the dry lentils. Put them in a saucepan with the finely chopped onion and carrot. Cover with water, bring to a boil and simmer for 25–35 minutes until the lentils crush easily. Drain thoroughly.",
        "Grind the oats. Mash half the lentils and vegetables, then fold back into the rest with the paprika and ground oats. Leave the mixture for 10 minutes to firm up.",
        "Heat the oven to 210°C. With damp hands, shape the mixture into patties about 1.5 cm thick. Arrange on a lined tray and brush both sides with the oil.",
        "Bake for 20–25 minutes, turning once a crust forms on the underside. Let the patties firm up briefly on the tray, then serve with the sliced tomato.",
      ],
    },
  },
];
