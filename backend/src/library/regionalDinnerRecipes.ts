import type { LibraryRecipe } from "./recipes.js";

/** One adult portion. Weights and methods are KoShiYam adaptations of the cited dishes. */
export const REGIONAL_DINNER_RECIPES: LibraryRecipe[] = [
  {
    id: "lib-bg-dinner-leek-walnut-peppers",
    name: { bg: "Чушки с праз и орехи върху прясно зеле", en: "Peppers with leeks and walnuts on braised cabbage" },
    meals: ["lunch", "dinner"], prepMinutes: 55, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    // Ivanka Stoeva's leek and walnut stuffing. Our fresh cabbage bed is sharpened with vinegar.
    culinaryReference: "https://zvezdev.com/recepta/palneni-chushki-s-praz-i-orehi",
    ingredients: [
      ["peppers", 140, "g"], ["leeks", 45, "g"], ["walnuts", 35, "g"], ["cabbage", 70, "g"],
      ["sunflower_oil", 6, "ml"], ["vinegar", 5, "ml"], ["paprika", 1, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Разрежете чушките надлъжно и почистете семките. Измийте праза между листата и го нарежете на тънки колелца. Накълцайте орехите, като оставите и малко по-едри парченца.",
        "Задушете праза в половината олио и малко вода за около 6 минути. Дръпнете от огъня, добавете орехите, червения пипер и половината сол. Разпределете плънката в чушките.",
        "Нарежете зелето на тънки ивици и го намачкайте с останалата сол. Сложете го в широк съд с капак с останалото олио и оцета. Сипете вода колкото да покрие дъното. Наредете чушките върху зелето с плънката нагоре.",
        "Варете под капак на тих огън около 30 минути, докато чушките омекнат. Добавете още малко вода, ако дъното остане сухо. Поднесете всяка чушка с част от зелето и сока.",
      ],
      en: [
        "Halve the peppers lengthways and remove the seeds. Rinse between the layers of the leeks and slice thinly. Chop the walnuts, leaving a few larger pieces.",
        "Soften the leeks for about 6 minutes with half the oil and a splash of water. Take off the heat and stir in the walnuts, paprika and half the salt. Spoon the filling into the pepper halves.",
        "Shred the cabbage and rub it with the remaining salt. Put it in a wide lidded pan with the vinegar and remaining oil. Add enough water to cover the bottom. Set the peppers on top, filling side up.",
        "Cover and simmer gently for about 30 minutes until the peppers are tender. Add more water if the pan starts to dry out. Serve the peppers with the cabbage and its cooking juices.",
      ],
    },
  },
  {
    id: "lib-bg-dinner-spinach-walnut-mushrooms",
    name: { bg: "Печурки със спанак и орехова плънка", en: "Mushroom caps filled with spinach and walnuts" },
    meals: ["lunch", "dinner"], prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    // Ivan Zvezdev's stuffed mushrooms. Fresh peppers and their pan juices moisten the walnut filling.
    culinaryReference: "https://zvezdev.com/recepta/postni-palneni-gabi",
    ingredients: [
      ["mushrooms", 220, "g"], ["spinach", 70, "g"], ["peppers", 55, "g"], ["walnuts", 32, "g"],
      ["sunflower_oil", 6, "ml"], ["garlic", 3, "g"], ["black_pepper", 0.3, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 200 °C. Почистете едри печурки, отделете пънчетата и ги накълцайте. Намажете шапките с половината олио и ги сложете с отвора нагоре в тава. Запечете ги за 8 минути.",
        "Наситнете чушката. Загрейте останалото олио в тиган и запържете чушката и пънчетата, докато течността се изпари. Добавете нарязания чесън и спанака. Разбърквайте, докато листата спаднат.",
        "Накълцайте орехите и ги прибавете в тигана с черния пипер и солта. Излейте събралия се в шапките сок в плънката. Разпределете я между печурките и върнете тавата във фурната за 10–12 минути, докато плънката леко се зачерви.",
      ],
      en: [
        "Heat the oven to 200°C. Wipe large mushrooms clean, remove the stems and chop them. Brush the caps with half the oil, place hollow side up in a baking dish and roast for 8 minutes.",
        "Finely dice the pepper. Fry it and the chopped stems in the remaining oil until their liquid cooks away. Add the chopped garlic and spinach, stirring until the leaves wilt.",
        "Chop the walnuts and stir into the pan with the salt and black pepper. Tip the juices from inside the caps into the filling. Divide it between the mushrooms and bake for another 10–12 minutes until the tops begin to brown.",
      ],
    },
  },
  {
    id: "lib-bg-dinner-chicken-lyutika",
    name: { bg: "Пиле на лютика с печени чушки и домати", en: "Roast chicken with Knezha-style pepper and tomato lyutika" },
    meals: ["lunch", "dinner"], prepMinutes: 55, difficulty: "novice", cuisine: "bulgarian", protein: "chicken",
    // Ivan Zvezdev, Knezha-style lyutika. Boneless breast lets a household roast individual portions.
    culinaryReference: "https://zvezdev.com/recepta/pile-na-lyutika",
    ingredients: [
      ["chicken_breast", 165, "g"], ["peppers", 135, "g"], ["tomatoes", 120, "g"], ["garlic", 4, "g"],
      ["sunflower_oil", 7, "ml"], ["black_pepper", 0.4, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 220 °C. Разполовете чушките, отстранете семките и ги наредете с кожата нагоре в тавичка. Сложете до тях доматите, нарязани на половинки. Печете около 25–30 минути до тъмни петна по чушките.",
        "Сложете пилешкото филе в отделна тавичка. Намажете го с олиото, поръсете с черен пипер и половината сол. Печете го заедно със зеленчуците. Проверете най-дебелата част след 18 минути и продължете, докато термометърът покаже поне 74 °C.",
        "Покрийте изпечените чушки за 5 минути, след което ги обелете. Скълцайте ги с доматите, счукания чесън и останалата сол. Оставете дребни парченца, за да запази лютиката текстурата си.",
        "Разделете готовото пиле на хапки с две вилици. Върнете го в неговата тавичка, покрийте с лютиката и запечете за още 5 минути. Разпределете и сока от тавата между порциите.",
      ],
      en: [
        "Heat the oven to 220°C. Halve and deseed the peppers and place them skin side up in a roasting dish. Add the halved tomatoes. Roast for about 25–30 minutes, until dark spots appear on the peppers.",
        "Put the chicken breast in a separate dish. Rub it with the oil, black pepper and half the salt. Roast alongside the vegetables. Test the thickest part after 18 minutes and continue until a thermometer reads at least 74°C.",
        "Cover the roasted peppers for 5 minutes, then peel. Chop with the tomatoes, crushed garlic and remaining salt. Leave some small pieces for the coarse texture of a lyutika.",
        "Pull the cooked chicken into bite-size pieces with two forks. Return it to its dish, cover with the lyutika and bake for another 5 minutes. Spoon the roasting juices over the portions.",
      ],
    },
  },
  {
    id: "lib-bg-dinner-mackerel-parcel",
    name: { bg: "Скумрия в хартия с праз и маслини", en: "Mackerel baked in parchment with leeks and olives" },
    meals: ["lunch", "dinner"], prepMinutes: 35, difficulty: "novice", cuisine: "bulgarian", protein: "fish",
    // Kristina Dimitrova, Bon Apeti. Separate parchment parcels work with fillets of different sizes.
    culinaryReference: "https://www.bonapeti.bg/recepti/skumriya-vav-folio-na-furna/",
    ingredients: [
      ["mackerel", 155, "g"], ["leeks", 45, "g"], ["carrots", 45, "g"], ["peppers", 60, "g"],
      ["olives", 20, "g"], ["olive_oil", 4, "ml"], ["black_pepper", 0.3, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 200 °C. Нарежете измития праз на тънки колелца, чушката на лентички, а моркова настържете. Обезкостете маслините и ги нарежете. Ако скумрията е цяла, почистете я и отделете филетата. Отстранете костиците и претеглете необходимото месо.",
        "За всяка порция сложете зеленчуците в средата на голям лист хартия за печене. Отгоре подредете рибата с кожата надолу, маслините, зехтина и черния пипер. Сгънете хартията и завийте краищата, за да задържите парата.",
        "Поставете пакетите в тава и печете 15–20 минути според дебелината. Отворете внимателно откъм далечния край. Ако в най-дебелата част рибата не е достигнала 63 °C, затворете и допечете. Поднесете с омекналите зеленчуци и сока от пакета.",
      ],
      en: [
        "Heat the oven to 200°C. Wash and thinly slice the leek, cut the pepper into strips and grate the carrot. Pit and slice the olives. If the mackerel is whole, clean and fillet it. Remove any pin bones and weigh out the fish called for.",
        "For each serving, pile the vegetables in the middle of a large sheet of baking parchment. Top with the fish, skin side down, then add the olives, olive oil and black pepper. Fold the paper over and crimp the edges to hold in the steam.",
        "Set the parcels on a tray and bake for 15–20 minutes, depending on thickness. Open the far edge carefully. If the thickest part of the fish has not reached 63°C, seal the parcel and cook a little longer. Serve with the vegetables and their juices.",
      ],
    },
  },
  {
    id: "lib-bg-dinner-drusan-kebap",
    name: { bg: "Друсан кебап с пресни домати", en: "Drusan kebap with fresh tomatoes" },
    meals: ["lunch", "dinner"], prepMinutes: 45, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    // Bon Apeti's lidded-pot technique with pork neck, finished with onions.
    culinaryReference: "https://www.bonapeti.bg/recepti/drusan-kebap/",
    ingredients: [
      ["pork_neck", 145, "g"], ["onions", 50, "g"], ["tomatoes", 120, "g"], ["sunflower_oil", 4, "ml"],
      ["black_pepper", 0.4, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Нарежете свинския врат на кубчета около 2 см и подсушете. Загрейте олиото в дълбока тенджера и запечете месото на един ред на умерено силен огън. При повече порции запържвайте на части.",
        "Поръсете месото със солта и черния пипер. Налейте малко гореща вода, колкото да се отделят запечените части от дъното. Намалете огъня, захлупете и оставете да къкри около 15 минути.",
        "Нарежете лука на полумесеци и го разпределете върху месото. Дръжте капака с ръкохватки и разклатете тенджерата с къси хоризонтални движения. Гответе още 8–12 минути, докато лукът омекне и в месото се измерят поне 63 °C.",
        "Оставете кебапа захлупен извън котлона за 3 минути. Нарежете доматите на шайби и поднесете до топлото месо и лука.",
      ],
      en: [
        "Cut the pork neck into roughly 2 cm cubes and pat dry. Heat the oil in a deep pot and brown the meat over medium-high heat in a single layer. Work in batches for several servings.",
        "Season with the salt and black pepper. Add a splash of hot water and loosen the browned bits from the bottom. Lower the heat, cover and simmer for about 15 minutes.",
        "Cut the onion into half-moons and scatter over the meat. Hold the lid in place with oven gloves and give the pot a few short sideways shakes. Cook for another 8–12 minutes until the onion is tender and the pork measures at least 63°C inside.",
        "Take the covered pot off the heat and let the pork rest for 3 minutes. Slice the tomatoes into rounds and serve alongside the warm pork and onions.",
      ],
    },
  },
];
