import type { LibraryRecipe } from "./recipes.js";

/** Practical portions of familiar dishes, paired with vegetables available in the ingredient catalog. */
export const BULGARIAN_PROTEIN_RECIPES: LibraryRecipe[] = [
  {
    id: "lib-bg-katak-breakfast",
    name: { bg: "Катък със сирене и масло с червен пипер", en: "White cheese katak with paprika butter" },
    meals: ["breakfast"], prepMinutes: 10, difficulty: "novice", cuisine: "bulgarian", protein: "dairy",
    culinaryReference: "https://www.bonapeti.bg/recepti/rodopski-katak/",
    ingredients: [
      ["white_cheese", 55, "g"], ["cottage_cheese", 60, "g"], ["yogurt", 40, "g"], ["butter", 5, "g"],
      ["paprika", 0.6, "g"], ["cucumbers", 65, "g"],
    ],
    steps: {
      bg: [
        "Натрошете сиренето в плитка купа. Намачкайте го с изварата и добавяйте киселото мляко по лъжица, докато се получи гъста разядка. Загладете я с гърба на лъжицата.",
        "Разтопете кравето масло в малък тиган на слаб огън. Отместете тигана от котлона, разбъркайте червения пипер в маслото и веднага полейте катъка.",
        "Нарежете краставицата на дълги пръчици и поднесете заедно с купичката за загребване.",
      ],
      en: [
        "Break the white cheese into small pieces in a shallow bowl. Mash in the cottage cheese, then add the yogurt a spoonful at a time to make a thick spread. Smooth the top with the back of the spoon.",
        "Melt the butter over low heat in a small pan. Take it off the heat, stir the paprika into the butter and drizzle over the katak straight away.",
        "Cut the cucumber into long sticks and serve alongside the bowl for scooping.",
      ],
    },
  },
  {
    id: "lib-bg-chicken-vreteno",
    name: { bg: "Пилешко вретено с кашкавал и гъби", en: "Chicken vreteno with kashkaval and mushrooms" },
    meals: ["lunch", "dinner"], prepMinutes: 45, difficulty: "moderate", cuisine: "bulgarian", protein: "chicken",
    culinaryReference: "https://www.bonapeti.bg/recepti/pileshko-vreteno/",
    ingredients: [
      ["chicken_breast", 165, "g"], ["kashkaval", 32, "g"], ["mushrooms", 45, "g"], ["pickles", 22, "g"],
      ["sunflower_oil", 6, "ml"], ["black_pepper", 0.4, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 200 °C. Нарежете гъбите на ситно и ги задушете с половината олио, докато водата им се изпари. Оставете ги да се охладят. Нарежете кашкавала и киселите краставички на къси пръчици.",
        "Разтворете всяко пилешко филе като книга и го изтънете равномерно между два листа хартия за печене. Поръсете с черен пипер. Сложете плънката близо до единия край. Подгънете страните навътре и навийте стегнато.",
        "Наредете вретената със затворената страна отдолу и намажете с останалото олио. Печете 20–30 минути според дебелината. Проверете в средата на най-дебелото руло с термометър и допечете до поне 74 °C, включително в плънката. Оставете за 3 минути и нарежете напречно.",
      ],
      en: [
        "Heat the oven to 200°C. Finely chop the mushrooms and cook with half the oil until their liquid has evaporated. Leave to cool. Cut the kashkaval and gherkins into short batons.",
        "Butterfly each chicken breast and flatten to an even thickness between sheets of baking parchment. Season with black pepper. Place the filling near one end. Fold in the sides and roll up tightly.",
        "Set the rolls seam-side down and brush with the remaining oil. Bake for 20–30 minutes, depending on thickness. Probe the centre of the widest roll and continue until the meat and filling reach at least 74°C. Rest for 3 minutes, then slice across.",
      ],
    },
  },
  {
    id: "lib-bg-mackerel-grill-lemon",
    name: { bg: "Скумрия на скара с лимон и топъл спанак", en: "Grilled mackerel with lemon and warm spinach" },
    meals: ["lunch", "dinner"], prepMinutes: 25, difficulty: "novice", cuisine: "bulgarian", protein: "fish",
    culinaryReference: "https://recepti.gotvach.bg/r-184031-Печена_скумрия_на_скара_с_лимонов_сок",
    ingredients: [
      ["mackerel", 175, "g"], ["spinach", 65, "g"], ["lemons", 20, "g"], ["sunflower_oil", 6, "ml"],
      ["black_pepper", 0.4, "g"], ["salt", 0.5, "g"],
    ],
    steps: {
      bg: [
        "Ако скумрията е цяла, почистете я и отделете филетата. Отстранете костиците и отмерете нужното месо. Подсушете кожата. Намажете от двете страни с половината олио и поръсете със солта и черния пипер.",
        "Загрейте скара или оребрен тиган. Поставете филетата с кожата надолу. Оставете ги 4–6 минути без да ги местите, след това обърнете с широка шпатула. Допечете още няколко минути до 63 °C в най-дебелата част.",
        "Загрейте останалото олио в чист тиган. Задушете спанака, докато омекне и се загрее добре. Ако е замразен, спазете времето за готвене върху опаковката. Добавете малко изцеден лимон. Разпределете филетата до спанака и поднесете с останалия лимон.",
      ],
      en: [
        "If starting with a whole mackerel, clean and fillet it. Remove the pin bones and weigh out the fish called for. Pat the skin dry. Brush both sides with half the oil and season with the salt and black pepper.",
        "Heat a grill or ridged pan. Cook the fillets skin side down for 4–6 minutes without moving them. Turn with a broad spatula and grill for a few more minutes until the thickest part reaches 63°C.",
        "Heat the remaining oil in a clean pan and cook the spinach until tender and piping hot. For frozen spinach, follow the cooking time on its packet. Finish with a squeeze of lemon. Serve the fillets beside the cooked spinach with the rest of the lemon.",
      ],
    },
  },
  {
    id: "lib-bg-paprika-shoulder",
    name: { bg: "Печена плешка с чесън и червен пипер", en: "Garlic and paprika roast pork shoulder" },
    meals: ["lunch", "dinner"], prepMinutes: 135, difficulty: "novice", cuisine: "bulgarian", protein: "pork",
    culinaryReference: "https://www.bonapeti.bg/recepti/svinsko-pecheno-v-hartiya/",
    ingredients: [
      ["pork_shoulder", 185, "g"], ["cabbage", 90, "g"], ["garlic", 3, "g"], ["butter", 5, "g"],
      ["paprika", 1, "g"], ["vinegar", 4, "ml"], ["salt", 0.8, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 170 °C. Нарежете плешката напречно на влакната на парчета с дебелина около 3 см. Стрийте чесъна с половината сол и го разбъркайте с мекото краве масло и червения пипер.",
        "Намажете месото със сместа. Подредете парчетата на един ред в съд за печене с плътен капак. Сипете вода колкото да покрие дъното. Захлупете и печете около 90 минути, докато месото започне да се разделя с вилица. При нужда долейте малко гореща вода и продължете печенето.",
        "Махнете капака за последните 10 минути, за да се запече плешката. Проверете за поне 63 °C в средата и оставете месото да почине поне 3 минути. През това време нарежете фино зелето и го намачкайте с оцета и останалата сол. Поднесете до месото със сока от печенето.",
      ],
      en: [
        "Heat the oven to 170°C. Cut the shoulder across the grain into pieces about 3 cm thick. Crush the garlic with half the salt and mix with the softened butter and paprika.",
        "Rub the mixture over the pork. Arrange in one layer in a baking dish with a tight-fitting lid. Add just enough water to cover the bottom. Cover and roast for about 90 minutes, until a fork starts to pull the meat apart. If needed, add a splash of hot water and cook longer.",
        "Uncover for the final 10 minutes to brown the top. Check that the centre has reached at least 63°C and rest for at least 3 minutes. Meanwhile, shred the cabbage and rub it with the vinegar and remaining salt. Serve beside the pork with its roasting juices.",
      ],
    },
  },
  {
    id: "lib-bg-speckled-meatballs",
    name: { bg: "Шарени телешки кюфтета с кисела краставичка", en: "Speckled beef kyufteta with kashkaval and gherkin" },
    meals: ["lunch", "dinner"], prepMinutes: 35, difficulty: "novice", cuisine: "bulgarian", protein: "mince",
    culinaryReference: "https://zvezdev.com/recepta/shareni-kyufteta",
    ingredients: [
      ["beef_mince", 145, "g"], ["kashkaval", 25, "g"], ["pickles", 25, "g"], ["onions", 16, "g"],
      ["cucumbers", 65, "g"], ["sunflower_oil", 5, "ml"], ["black_pepper", 0.4, "g"],
    ],
    steps: {
      bg: [
        "Подсушете киселата краставичка и я нарежете на дребни кубчета. Накълцайте лука и нарежете кашкавала на ситно. Омесете ги с каймата и черния пипер, докато сместа започне да се задържа на топка.",
        "С влажни ръце оформете плоски кюфтета с дебелина около 2 см. Приберете видимите парченца кашкавал навътре и оставете кюфтетата в хладилника за 10 минути, за да стегнат.",
        "Намажете нагорещен оребрен тиган с олиото. Печете кюфтетата на умерен огън около 5 минути от всяка страна, без да ги притискате. Допечете до поне 71 °C в средата. Нарежете прясната краставица на резени и сервирайте с кюфтетата.",
      ],
      en: [
        "Pat the gherkin dry and dice finely. Chop the onion and cut the kashkaval into small pieces. Knead into the mince with the black pepper until the mixture holds together.",
        "With damp hands, shape into patties about 2 cm thick. Tuck any exposed bits of cheese inside and chill the patties for 10 minutes to help them hold their shape.",
        "Brush a hot ridged pan with the oil. Cook the patties over medium heat for about 5 minutes per side without pressing them. Continue until the centres reach at least 71°C. Slice the fresh cucumber into rounds and serve alongside the patties.",
      ],
    },
  },
  {
    id: "lib-bg-mackerel-walnut-spread",
    name: { bg: "Пастет от печена скумрия с орехи", en: "Roast mackerel and walnut spread" },
    meals: ["breakfast", "lunch"], prepMinutes: 35, difficulty: "novice", cuisine: "bulgarian", protein: "fish",
    culinaryReference: "https://recepti.gotvach.bg/r-84942-Пастет_от_печена_скумрия",
    ingredients: [
      ["mackerel", 105, "g"], ["walnuts", 18, "g"], ["butter", 7, "g"], ["lemons", 12, "g"],
      ["cucumbers", 80, "g"], ["black_pepper", 0.3, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 200 °C. Ако скумрията е цяла, почистете я и отделете филетата. Претеглете необходимото месо. Положете го с кожата надолу в малка тава върху хартия за печене.",
        "Печете 12–18 минути според дебелината, докато рибата достигне 63 °C в средата. Оставете леко да се охлади. Махнете кожата, проверете внимателно за костици и разделете месото на малки парченца.",
        "Счукайте орехите. Намачкайте ги с топлата скумрия, кравето масло, черния пипер и малко изцеден лимон. Нарежете краставицата по диагонал на дебели резени и разпределете пастета върху тях при поднасяне.",
      ],
      en: [
        "Heat the oven to 200°C. If starting with a whole mackerel, clean and fillet it. Weigh out the fish called for. Place skin side down in a small dish lined with baking parchment.",
        "Roast for 12–18 minutes, depending on thickness, until the centre reaches 63°C. Cool briefly. Lift off the skin, check carefully for pin bones and flake the fish.",
        "Crush the walnuts. Mash with the warm mackerel, butter, black pepper and a squeeze of lemon. Cut the cucumber diagonally into thick slices and spoon the spread onto them just before serving.",
      ],
    },
  },
];
