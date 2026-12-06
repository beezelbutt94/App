import type { LibraryRecipe } from "./recipes.js";

export const BANITSA_RECIPES: LibraryRecipe[] = [
  {
    id: "lib-bg-banitsa-hand-rolled-cheese",
    name: { bg: "Домашно точена вита баница със сирене", en: "Hand-rolled sirene banitsa" },
    meals: ["breakfast", "lunch"], prepMinutes: 90, difficulty: "test_of_skill", cuisine: "bulgarian", protein: "dairy",
    culinaryReference: "https://az-gotvia.bg/recepta/tochena-banitsa-sys-sirene",
    ingredients: [["flour", 80, "g"], ["white_cheese", 55, "g"], ["sunflower_oil", 12, "ml"],
      ["vinegar", 2, "ml"], ["salt", 1, "g"]],
    steps: {
      bg: [
        "Отделете малко брашно за плота. Към останалото прибавете солта, оцета, една четвърт от олиото и по 56 мл хладка вода на 100 г брашно. Месете 6–8 минути до еластично тесто.",
        "Направете две топчета за всяка порция. Покрийте ги за 30 минути, после разточете върху набрашнения плот. Краищата на всяка кора трябва да са тънки колкото средата.",
        "Намажете корите с малко олио и разпределете натрошеното сирене по тях. Навийте ги хлабаво. Върху хартия за печене завийте едното руло в кръг, а с другото продължете спиралата.",
        "Намажете отгоре с останалото олио. Печете при 190°C за 25–30 минути, докато и дъното се зачерви. Оставете баницата 5 минути преди разрязване.",
      ],
      en: [
        "Reserve a little flour for rolling. Add the salt, vinegar, a quarter of the oil and 56 ml lukewarm water per 100 g flour to the rest. Knead for 6–8 minutes until elastic.",
        "Make two dough balls per serving. Cover for 30 minutes, then roll them out on the floured worktop. Roll the edges as thin as the centre.",
        "Lightly oil the sheets and scatter crumbled sirene over them. Roll them loosely. On baking paper, coil the first roll into a circle and wind the second around it.",
        "Brush with the remaining oil. Bake at 190°C for 25–30 minutes until the underside is golden too. Let the coil stand for 5 minutes before cutting.",
      ],
    },
  },
  {
    id: "lib-bg-banitsa-spinach-leek",
    name: { bg: "Вита баница със спанак, праз и сирене", en: "Spinach, leek and sirene banitsa" },
    meals: ["lunch", "dinner"], prepMinutes: 55, difficulty: "moderate", cuisine: "bulgarian", protein: "dairy",
    culinaryReference: "https://www.bonapeti.bg/recepti/banitsa-sas-spanak-i-praz/",
    ingredients: [["filo_pastry", 65, "g"], ["spinach", 125, "g"], ["leeks", 55, "g"],
      ["white_cheese", 55, "g"], ["olive_oil", 12, "ml"], ["black_pepper", 0.3, "g"]],
    steps: {
      bg: [
        "Измийте праза между пластовете, нарежете го на тънко и го задушете 5 минути в половината зехтин. Добавете измития спанак и гответе, докато дъното на тигана остане сухо.",
        "Разстелете зеленчуците в чиния, за да се охладят. Прибавете натрошеното сирене и черния пипер. Загрейте фурната до 180°C.",
        "Разделете корите по двойки и леко ги намажете със зехтин. Наредете плънката по дългия край на всяка двойка. Навийте на рула и ги подредете в спирала върху хартия за печене.",
        "Намажете спиралата с останалия зехтин. Печете 30–35 минути, докато гънките станат златисти и хрупкави.",
      ],
      en: [
        "Rinse between the leek layers, slice thinly and soften in half the olive oil for 5 minutes. Add the washed spinach and cook until the bottom of the pan is dry.",
        "Spread the vegetables on a plate to cool. Fold in the crumbled sirene and black pepper. Heat the oven to 180°C.",
        "Pair up the filo sheets and brush lightly with olive oil. Spoon filling along the long edge of each pair. Roll them up and arrange the rolls in a spiral on baking paper.",
        "Brush the spiral with the remaining olive oil. Bake for 30–35 minutes until the folds are golden and crisp.",
      ],
    },
  },
  {
    id: "lib-bg-banitsa-rhodope-rice-klin",
    name: { bg: "Родопски клин с ориз и сирене", en: "Rhodope rice and sirene klin" },
    meals: ["lunch", "dinner"], prepMinutes: 80, difficulty: "test_of_skill", cuisine: "bulgarian", protein: "eggs",
    culinaryReference: "https://sofiamel.bg/bg/recipes/rodopski-klin",
    ingredients: [["flour", 50, "g"], ["rice", 35, "g"], ["milk", 55, "ml"], ["eggs", 1, "pc"],
      ["white_cheese", 35, "g"], ["butter", 8, "g"], ["vinegar", 1, "ml"], ["salt", 0.5, "g"]],
    steps: {
      bg: [
        "Оставете малко брашно за разточване. Омесете останалото със солта, оцета и по 56 мл вода на 100 г брашно. Покрийте и оставете тестото да се отпусне за 20 минути.",
        "През това време залейте ориза с млякото и същото количество вода. Варете на слаб огън с капак 12–15 минути, докато зърната поемат течността. Разстелете ориза на тънък слой да поизстине.",
        "Разбъркайте хладкия ориз с натрошеното сирене и разбитите яйца. Разточете две тънки кори върху набрашнен плот, едната малко по-голяма от другата.",
        "Намажете плитка метална тавичка с масло. С по-голямата кора покрийте дъното и стените. Разстелете плънката до 2 см дебелина, покрийте с втората кора и загънете краищата навътре.",
        "Разпределете останалото масло отгоре. Печете в загрята до 180°C фурна за 30–35 минути. Кората трябва да е златиста, а плънката да е стегнала и в средата.",
      ],
      en: [
        "Reserve a little flour for rolling. Knead the rest with the salt, vinegar and 56 ml water per 100 g flour. Cover and rest the dough for 20 minutes.",
        "Meanwhile, put the rice in a pan with the milk and an equal volume of water. Cover and simmer for 12–15 minutes until the rice absorbs the liquid. Spread it out in a thin layer to cool briefly.",
        "Stir the crumbled sirene and beaten eggs into the lukewarm rice. On a floured surface roll out two thin sheets, making one slightly larger.",
        "Butter a shallow metal baking dish. Line the base and sides with the larger sheet. Spread the filling up to 2 cm deep, cover with the second sheet and fold the edges inwards.",
        "Dot the top with the remaining butter. Bake in a preheated oven at 180°C for 30–35 minutes, until the pastry is golden and the filling is set in the centre.",
      ],
    },
  },
  {
    id: "lib-bg-banitsa-potato-leek",
    name: { bg: "Баница с картофи и праз", en: "Potato and leek banitsa" },
    meals: ["lunch", "dinner"], prepMinutes: 55, difficulty: "moderate", cuisine: "bulgarian", protein: "veg",
    culinaryReference: "https://recepti.gotvach.bg/r-190476-Постна_баница_с_картофи_и_праз",
    ingredients: [["filo_pastry", 60, "g"], ["potatoes", 170, "g"], ["leeks", 60, "g"],
      ["sunflower_oil", 12, "ml"], ["black_pepper", 0.3, "g"], ["salt", 1, "g"]],
    steps: {
      bg: [
        "Обелете и настържете картофите на едро, после ги изстискайте. Измийте праза и го нарежете ситно. В половината олио задушете праза 3 минути.",
        "Прибавете картофите, солта и черния пипер. Разбърквайте 7–8 минути, докато картофените стърготини започнат да омекват. Оставете плънката да поизстине.",
        "Подредете половината кори в плитка тавичка върху хартия за печене. Намажете тънко между тях с олио. Разпределете картофите на равен слой и покрийте с останалите кори.",
        "Намажете горната кора с останалото олио и я напръскайте с вода. Печете на 185°C за 30–35 минути. Проверете в средата с нож дали картофите са омекнали.",
      ],
      en: [
        "Peel and coarsely grate the potatoes, then squeeze out their liquid. Wash and finely slice the leek. Soften it in half the oil for 3 minutes.",
        "Add the potatoes, salt and black pepper. Stir for 7–8 minutes until the shreds begin to soften. Let the filling cool briefly.",
        "Line a shallow baking dish with baking paper and lay in half the filo, brushing lightly with oil between the sheets. Spread the potatoes evenly and cover with the remaining filo.",
        "Brush the top sheet with the remaining oil and sprinkle it with water. Bake at 185°C for 30–35 minutes. Test the potatoes in the centre with a knife to make sure they are tender.",
      ],
    },
  },
  {
    id: "lib-bg-banitsa-tikvenik",
    name: { bg: "Тиквеник с орехи и канела", en: "Tikvenik with pumpkin, walnuts and cinnamon" },
    meals: ["breakfast", "snack"], prepMinutes: 55, difficulty: "moderate", cuisine: "bulgarian", protein: "veg",
    culinaryReference: "https://www.bonapeti.bg/recepti/tikvenik4/",
    ingredients: [["filo_pastry", 50, "g"], ["pumpkin", 150, "g"], ["walnuts", 15, "g"],
      ["sugar", 12, "g"], ["cinnamon", 0.5, "g"], ["sunflower_oil", 9, "ml"]],
    steps: {
      bg: [
        "Настържете почистената тиква на едро. Сложете я в тиган с една трета от олиото. Гответе 8–10 минути, докато омекне и течността се изпари.",
        "Дръпнете тигана от огъня. Сложете канелата и охладете плънката. Накълцайте орехите и ги размесете със захарта.",
        "Намажете корите съвсем тънко с олио и ги сложете две по две. Разпределете тиквата по единия им край, поръсете я с ореховата смес и навийте на свободни рула.",
        "Сложете рулата със сгъвката надолу върху хартия за печене. Намажете ги с останалото олио. Печете на 180°C за 25–30 минути и оставете да се охладят върху решетка, за да останат хрупкави отдолу.",
      ],
      en: [
        "Coarsely grate the peeled pumpkin. Put it in a pan with a third of the oil. Cook for 8–10 minutes until tender and any released liquid has evaporated.",
        "Take the pan off the heat, stir in the cinnamon and cool the filling. Chop the walnuts and mix them with the sugar.",
        "Lightly oil the filo sheets and stack them in pairs. Spoon pumpkin along one edge of each pair, scatter the walnut mixture over it and roll loosely.",
        "Place the rolls seam-side down on baking paper. Brush with the remaining oil. Bake at 180°C for 25–30 minutes, then cool on a rack so the base stays crisp.",
      ],
    },
  },
  {
    id: "lib-bg-banitsa-milk-custard",
    name: { bg: "Млечна баница със запечени кори", en: "Milk custard banitsa with toasted filo" },
    meals: ["breakfast", "snack"], prepMinutes: 50, difficulty: "moderate", cuisine: "bulgarian", protein: "dairy",
    culinaryReference: "https://www.bonapeti.bg/recepti/mlechna-banitsa1/",
    ingredients: [["filo_pastry", 45, "g"], ["milk", 140, "ml"], ["eggs", 1, "pc"],
      ["sugar", 14, "g"], ["butter", 8, "g"]],
    steps: {
      bg: [
        "Загрейте фурната до 180°C. Намажете малка плитка тавичка с част от маслото. Нагънете корите като хармоника и ги сложете изправени една до друга в тавичката.",
        "Разтопете останалото масло и го разпределете по гънките. Запечете за 10–12 минути, докато връхчетата леко покафенеят.",
        "Разбийте яйцата със захарта, налейте млякото и разбъркайте. Извадете тавичката и сипете сместа между гънките, като оставите връхчетата открити.",
        "Върнете баницата във фурната за 18–25 минути, докато млечната смес се стегне и в средата. Оставете я 5 минути преди сервиране.",
      ],
      en: [
        "Heat the oven to 180°C. Grease a small shallow baking dish with some of the butter. Pleat the filo sheets like a concertina and stand the folds side by side in the dish.",
        "Melt the remaining butter and brush it over the folds. Toast for 10–12 minutes until the tips start turning brown.",
        "Beat the eggs with the sugar, pour in the milk and stir. Take out the dish and pour the mixture between the folds, leaving the tips exposed.",
        "Return to the oven for 18–25 minutes until the custard has set all the way to the centre. Leave for 5 minutes before serving.",
      ],
    },
  },
];
