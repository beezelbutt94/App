import type { LibraryRecipe } from "./recipes.js";

/** Original KoShiYam portions and bilingual instructions. Links identify the culinary references. */
export const SANDWICH_RECIPES: LibraryRecipe[] = [
  {
    id: "lib-bg-sandwich-mince-printsesi",
    name: { bg: "Принцеси с кайма и червен пипер", en: "Printsesi with minced meat and paprika" },
    meals: ["breakfast", "lunch"], prepMinutes: 30, difficulty: "novice", cuisine: "bulgarian", protein: "mince",
    // Ivan Zvezdev, "Принцеси".
    culinaryReference: "https://zvezdev.com/рецепта/принцеси",
    ingredients: [
      ["bread_white", 80, "g"], ["mixed_mince", 85, "g"], ["paprika", 1, "g"], ["kashkaval", 15, "g"],
    ],
    steps: {
      bg: [
        "Включете фурната на 200 °C. Нарежете хляба на широки филии и ги подредете върху хартия за печене.",
        "Размесете каймата с червения пипер и малко студена вода. Притиснете я с вилица върху филиите на равен тънък пласт, чак до краищата.",
        "Печете 10 минути. Настържете кашкавала върху каймата и върнете във фурната. Извадете, когато кашкавалът се разтопи и термометърът покаже най-малко 72 °C в средата на месото.",
      ],
      en: [
        "Heat the oven to 200°C. Cut the bread into broad slices and lay them on a lined baking tray.",
        "Work the paprika and a splash of cold water into the mince. Use a fork to press a thin, even layer of meat over each slice, right up to the edges.",
        "Bake for 10 minutes, then grate the kashkaval over the meat. Return to the oven until the topping melts and a thermometer reads at least 72°C in the centre of the meat.",
      ],
    },
  },
  {
    id: "lib-bg-sandwich-rhodope-curd",
    name: { bg: "Филии с родопска разядка от извара", en: "Toast with Rhodope-style curd and gherkin spread" },
    meals: ["breakfast", "lunch"], prepMinutes: 15, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    // Ivan Zvezdev, "Родопска закуска".
    culinaryReference: "https://zvezdev.com/рецепта/родопска-закуска",
    ingredients: [
      ["bread_wholegrain", 75, "g"], ["cottage_cheese", 95, "g"], ["pickles", 30, "g"], ["olives", 15, "g"],
      ["butter", 5, "g"], ["paprika", 1, "g"], ["garlic", 2, "g"],
    ],
    steps: {
      bg: [
        "Отцедете киселите краставички и ги нарежете на ситно. Почистете маслините от костилките и ги нарежете на шайби.",
        "Разтопете кравето масло на слаб огън. Отместете тигана, добавете червения пипер и разбъркайте с изварата, счукания чесън и краставичките.",
        "Препечете хляба от двете страни. Изчакайте да спре да пуска пара, намажете с разядката и подредете маслините отгоре.",
      ],
      en: [
        "Drain and finely dice the gherkins. Remove any olive stones and slice the olives into rings.",
        "Melt the butter over low heat. Take the pan off the heat, stir in the paprika, then mash into the cottage cheese with the crushed garlic and gherkins.",
        "Toast the bread on both sides. Let the steam escape before spreading it with the curd mixture and adding the olives.",
      ],
    },
  },
  {
    id: "lib-bg-sandwich-egg-lyutenitsa", wholeEggPerServing: true,
    name: { bg: "Филия на тиган с яйце в средата и лютеница", en: "Egg-in-the-hole toast with lyutenitsa" },
    meals: ["breakfast"], prepMinutes: 15, difficulty: "novice", cuisine: "bulgarian", protein: "eggs",
    // Gotvach contributor #181034, "Бързи филийки с лютеница и яйце за закуска".
    culinaryReference: "https://recepti.gotvach.bg/r-116232-Бързи_филийки_с_лютеница_и_яйце_за_закуска",
    ingredients: [
      ["bread_white", 65, "g"], ["eggs", 1, "pc"], ["lutenitsa", 35, "g"], ["sunflower_oil", 4, "ml"],
    ],
    steps: {
      bg: [
        "С малка чаша изрежете отвор в средата на широка филия. Запазете кръгчето хляб за топене.",
        "Намажете тигана с олиото и сложете филията и изрязаната среда на умерен огън. Щом се зачервят отдолу, обърнете ги и чукнете яйцето в отвора.",
        "Намалете котлона и похлупете, докато белтъкът и жълтъкът стегнат. Намажете хрупкавия ръб и кръгчето с лютеница и поднесете заедно.",
      ],
      en: [
        "Use a small glass to cut a hole in the middle of a broad slice of bread. Keep the centre for dipping.",
        "Brush a frying pan with the oil. Toast the slice and the cut-out over medium heat until the undersides colour. Turn both pieces and crack the egg into the opening.",
        "Lower the heat and cover until both the white and the yolk are firm. Spread the crisp rim and cut-out with lyutenitsa and serve together.",
      ],
    },
  },
  {
    id: "lib-bg-sandwich-shopska-cheese",
    name: { bg: "Сандвич по шопски със сирене в яйчена коричка", en: "Shopska sandwich with egg-coated white cheese" },
    meals: ["lunch", "dinner"], prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    // Bon Apeti, "Бургер по шопски".
    culinaryReference: "https://www.bonapeti.bg/recepti/burger-po-shopski/",
    ingredients: [
      ["bread_white", 75, "g"], ["white_cheese", 50, "g"], ["eggs", 1, "pc"], ["flour", 8, "g"],
      ["sunflower_oil", 5, "ml"], ["cucumbers", 35, "g"], ["tomatoes", 45, "g"], ["peppers", 40, "g"],
    ],
    steps: {
      bg: [
        "Нарежете чушката на тънки ленти. Запечете ги в тиган с половината олио, докато омекнат, и ги извадете в чиния.",
        "Разбийте яйцето с брашното. Нарежете сиренето на плочка и я потопете в сместа. В същия тиган сложете останалото олио и плочката. Излейте остатъка от сместа около сиренето.",
        "Щом долната страна се стегне, подгънете краищата навътре и обърнете. Гответе, докато яйчената коричка стегне и от двете страни.",
        "Подсушете резените домат и краставица. Сложете ги между две филии хляб заедно с чушката и още топлото сирене.",
      ],
      en: [
        "Cut the pepper into thin strips. Soften them in a frying pan with half the oil, then lift them onto a plate.",
        "Beat the egg and flour together. Cut a slab of white brined cheese and dip it in the mixture. Put the remaining oil and the cheese into the same pan. Pour the rest of the mixture around the slab.",
        "Once the underside sets, fold in the edges and turn. Cook until the egg coating is set all the way through.",
        "Slice the tomato and cucumber and pat the slices dry. Layer them between two slices of bread with the soft pepper and warm cheese.",
      ],
    },
  },
  {
    id: "lib-bg-sandwich-pepper-leek-lyutika",
    name: { bg: "Печени филии с лютика от чушки и праз", en: "Roast pepper and leek lyutika on toast" },
    meals: ["breakfast", "lunch"], prepMinutes: 40, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    // Bon Apeti, "Лютика от сушени чушки с праз". This version roasts fresh peppers.
    culinaryReference: "https://www.bonapeti.bg/recepti/lyutika-ot-susheni-chushki-s-praz/",
    ingredients: [
      ["bread_wholegrain", 85, "g"], ["peppers", 120, "g"], ["leeks", 30, "g"], ["garlic", 2, "g"],
      ["sunflower_oil", 6, "ml"], ["vinegar", 4, "ml"],
    ],
    steps: {
      bg: [
        "Разполовете чушката, махнете семките и я сложете с кожата нагоре в тава. Печете при 220 °C за около 20 минути, докато кожата потъмнее на места.",
        "Покрийте чушката в купа за 5 минути, обелете и накълцайте. Нарежете праза възможно най-ситно и го претрийте с оцета, за да омекне.",
        "Намачкайте чушката с праза, счукания чесън и олиото. Препечете филиите и разпределете лютиката върху тях непосредствено преди поднасяне.",
      ],
      en: [
        "Halve and deseed the pepper. Lay it skin-side up on a tray and roast at 220°C for about 20 minutes, until the skin blisters in patches.",
        "Cover the pepper in a bowl for 5 minutes, then peel and chop it. Mince the leek and rub it with the vinegar to soften it.",
        "Mash the pepper with the leek, crushed garlic and oil, leaving some texture. Toast the bread and spoon on the lyutika just before serving.",
      ],
    },
  },
  {
    id: "lib-bg-sandwich-walnut-garlic",
    name: { bg: "Филии с орехово-чеснова разядка", en: "Toast with walnut and garlic spread" },
    meals: ["breakfast", "lunch"], prepMinutes: 15, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    // Galq.Grigorova, "Разядка с чесън".
    culinaryReference: "https://www.gotvetesmen.com/recepta/razyadka-s-cesn",
    ingredients: [
      ["bread_wholegrain", 75, "g"], ["walnuts", 25, "g"], ["garlic", 3, "g"],
      ["olive_oil", 5, "ml"], ["vinegar", 4, "ml"],
    ],
    steps: {
      bg: [
        "Отделете малко от меката среда на хляба, намокрете я с вода и изстискайте. Нарежете останалия хляб на филии за препичане.",
        "Счукайте орехите и чесъна на ситно в хаванче. Прибавете навлажнения хляб и оцета и разтрийте, като наливате зехтина на тънка струя.",
        "Ако сместа е суха, разбъркайте с малко вода, колкото да се маже лесно. Препечете филиите на сух тиган и разстелете разядката по тях.",
      ],
      en: [
        "Pinch some of the soft crumb from the bread, wet it with water and squeeze it out. Slice the rest of the bread for toasting.",
        "Pound the walnuts and garlic finely in a mortar. Work in the damp crumb and vinegar, then drizzle in the olive oil as you grind.",
        "Loosen a dry mixture with just enough water to spread it. Toast the slices in a dry pan and cover them with the walnut spread.",
      ],
    },
  },
];
