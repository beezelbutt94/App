import type { LibraryRecipe } from "./recipes.js";

/** Independently written adult portions. Dry pulses and rice are weighed before cooking. */
export const BULGARIAN_PLANT_MAINS: LibraryRecipe[] = [
  {
    id: "lib-bg-plant-lentil-moussaka",
    name: { bg: "Мусака от леща с картофено пюре", en: "Lentil moussaka with a potato topping" },
    meals: ["lunch", "dinner"], prepMinutes: 70, difficulty: "novice", cuisine: "bulgarian", protein: "legumes",
    culinaryReference: "https://www.bonapeti.bg/recepti/musaka-ot-leshta-zryal-fasul-i-zalivka-ot-kartofi/",
    ingredients: [
      ["lentils", 70, "g"], ["potatoes", 170, "g"], ["canned_tomatoes", 90, "g"], ["carrots", 45, "g"],
      ["onions", 35, "g"], ["sunflower_oil", 7, "ml"], ["paprika", 1, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Промийте лещата, залейте я с вода и я сварете до омекване според указанията на пакета. В друга тенджера сварете обелените картофи на малки кубчета. Запазете малко от картофената вода и отцедете двете тенджери.",
        "Загрейте фурната на 200 °C. Нарежете лука и моркова на ситно и ги задушете с половината олио и малко вода. Когато морковът омекне, добавете червения пипер, намачканите домати и лещата. Бъркайте на котлона, докато прокараната по дъното лъжица оставя следа.",
        "Намачкайте картофите със солта и останалото олио. Доливайте по малко от запазената вода, колкото пюрето да може да се разстила. Прехвърлете лещата в плитък съд, покрийте с пюрето и прокарайте вилица по повърхността.",
        "Печете 20–25 минути, докато ръбчетата на пюрето се зачервят. Изчакайте 5 минути, преди да разпределите мусаката.",
      ],
      en: [
        "Rinse the lentils, cover with water and cook until tender following the packet directions. In a separate pot, boil the peeled, diced potatoes. Save a little of the potato cooking water, then drain both pots.",
        "Heat the oven to 200°C. Finely chop the onion and carrot and soften them with half the oil and a splash of water. Once the carrot is tender, stir in the paprika, crushed tomatoes and lentils. Cook, stirring, until a spoon drawn across the bottom leaves a clear trail.",
        "Mash the potatoes with the salt and remaining oil, adding just enough reserved water to make them spreadable. Transfer the lentils to a shallow baking dish, cover with the potato mash and draw a fork across the top.",
        "Bake for 20–25 minutes until the ridges begin to brown. Let the moussaka settle for 5 minutes before serving.",
      ],
    },
  },
  {
    id: "lib-bg-plant-lentil-cabbage-rolls",
    name: { bg: "Сарми от прясно зеле с леща и ориз", en: "Fresh cabbage rolls with lentils and rice" },
    meals: ["lunch", "dinner"], prepMinutes: 80, difficulty: "moderate", cuisine: "bulgarian", protein: "legumes",
    culinaryReference: "https://www.bonapeti.bg/recepti/postni-zelevi-sarmi/",
    ingredients: [
      ["cabbage", 200, "g"], ["lentils", 55, "g"], ["rice", 45, "g"], ["canned_tomatoes", 100, "g"],
      ["onions", 35, "g"], ["sunflower_oil", 6, "ml"], ["paprika", 1, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Отделете широки цели листа от прясното зеле. Попарете ги за 3–5 минути, докато се огъват, после ги отцедете и изтънете дебелата жилка с нож. Нарежете късите листа и изрезките и покрийте с тях дъното на тенджера.",
        "Сварете промитите леща и ориз в отделни съдове според указанията на опаковките. Отцедете ги, когато са меки, но все още цели. През това време задушете ситно нарязания лук в олиото. Прибавете червения пипер, солта, лещата и ориза.",
        "Разпределете плънката между листата. Подгънете двата края на всеки лист навътре и навийте сармите. Наредете ги плътно върху накълцаното зеле със затворената страна отдолу. Ако остане плънка, сложете я в пролуките.",
        "Смачкайте доматите и ги разпределете върху сармите. Долейте гореща вода до половината от височината им. Захлупете и оставете да къкрят 25–30 минути, докато и дебелите части на листата станат крехки. Поднесете със соса от тенджерата.",
      ],
      en: [
        "Separate the broad, intact cabbage leaves. Blanch for 3–5 minutes until they bend without breaking, then drain and shave down the thick rib with a knife. Chop any small leaves and trimmings and use them to line a pot.",
        "Rinse the lentils and rice and cook in separate pans following their packet directions. Drain when tender but still intact. Meanwhile, soften the finely chopped onion in the oil, then mix in the paprika, salt, lentils and rice.",
        "Divide the filling between the leaves. Fold in the sides and roll each leaf up. Pack the rolls seam-side down over the chopped cabbage. Spoon any extra filling into the gaps.",
        "Crush the tomatoes and spoon over the rolls. Pour in enough hot water to come halfway up their sides. Cover and simmer for 25–30 minutes, until even the thick parts of the leaves are tender. Spoon the pan juices over the rolls at the table.",
      ],
    },
  },
  {
    id: "lib-bg-plant-white-bean-salad",
    name: { bg: "Салата от бял фасул с краставица и крутони", en: "White bean salad with cucumber and croutons" },
    meals: ["lunch", "dinner"], prepMinutes: 600, difficulty: "novice", cuisine: "bulgarian", protein: "legumes",
    culinaryReference: "https://www.bonapeti.bg/recepti/svezha-bobena-salata/",
    ingredients: [
      ["dry_beans", 80, "g"], ["cucumbers", 80, "g"], ["tomatoes", 95, "g"], ["bread_wholegrain", 40, "g"],
      ["lemons", 25, "g"], ["sunflower_oil", 6, "ml"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Започнете предната вечер. Залейте сухия бял фасул със студена вода и оставете в хладилника за 8 часа. Отцедете, изплакнете и прехвърлете в тенджера с достатъчно прясна вода.",
        "Кипнете фасула и го оставете да ври силно поне 30 минути. После оставете да се досвари на по-тих огън. Проверете дали няколко от зърната лесно се смачкват, без твърда среда. Ако на пакета е посочено по-дълго време, спазете го. Отцедете.",
        "Нарежете пълнозърнестия хляб на кубчета и ги препечете на сух тиган. Смесете боба, докато е още топъл, с олиото, солта и прясно изцеден лимонов сок.",
        "Нарежете краставицата и домата на хапки. Когато фасулът поизстине, прибавете зеленчуците и разпределете крутоните отгоре непосредствено преди поднасяне.",
      ],
      en: [
        "Start the evening before. Cover the dry white beans generously with cold water and leave in the fridge for 8 hours. Drain, rinse and put in a pot with plenty of fresh water.",
        "Bring the beans to a rolling boil and keep them boiling for at least 30 minutes. Then simmer until fully tender. Check that several beans crush easily with no firm centre. Follow any longer cooking time on the packet. Drain.",
        "Dice the wholegrain bread and toast the cubes in a dry frying pan. While the beans are still warm, toss them with the oil, salt and freshly squeezed lemon juice.",
        "Cut the cucumber and tomato into bite-sized pieces. When the beans have cooled a little, mix in the vegetables and scatter the croutons over the salad just before serving.",
      ],
    },
  },
  {
    id: "lib-bg-plant-mushroom-kasha",
    name: { bg: "Гъбена каша с препечен пълнозърнест хляб", en: "Mushroom kasha with wholegrain toast" },
    meals: ["lunch", "dinner"], prepMinutes: 35, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    culinaryReference: "https://www.cookwithasmile.com/гъбена-каша-каша-гъби/",
    ingredients: [
      ["mushrooms", 180, "g"], ["flour", 35, "g"], ["bread_wholegrain", 70, "g"],
      ["sunflower_oil", 8, "ml"], ["black_pepper", 0.5, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Почистете печурките и ги нарежете на тънки резени. Сложете ги в малка тенджера, налейте вода колкото да ги покрие и варете около 10 минути. Извадете с решетъчна лъжица и запазете цялата гъбена отвара.",
        "Загрейте олиото на умерен огън в дълбок тиган. Сипете брашното и го разбърквайте около 2 минути, докато се затопли равномерно и започне да променя цвета си. Отместете от огъня. Добавяйте постепенно отварата, като разбивате с тел.",
        "Върнете тигана на слаб огън. Прибавете печурките, солта и черния пипер и оставете да къкри още 8–10 минути. Ако кашата стане прекалено гъста, разредете с малко гореща вода. Препечете хляба и го поднесете до горещата каша.",
      ],
      en: [
        "Clean the mushrooms and slice them thinly. Put them in a small pot, add just enough water to cover and simmer for about 10 minutes. Lift them out with a slotted spoon and keep all the mushroom cooking liquid.",
        "Heat the oil over medium heat in a deep frying pan. Add the flour and stir for about 2 minutes until evenly heated and just beginning to colour. Take off the heat and gradually whisk in the reserved liquid.",
        "Return the pan to low heat and add the mushrooms, salt and black pepper. Let the kasha bubble gently for another 8–10 minutes, thinning with a little hot water if needed. Toast the bread and serve alongside the hot kasha.",
      ],
    },
  },
  {
    id: "lib-bg-plant-roasted-peppers-olives",
    name: { bg: "Печени чушки в доматен сос с маслини и пълнозърнест хляб", en: "Roasted peppers in tomato and olive sauce with wholegrain toast" },
    meals: ["lunch", "dinner"], prepMinutes: 50, difficulty: "novice", cuisine: "bulgarian", protein: "veg",
    culinaryReference: "https://www.bonapeti.bg/recepti/pecheni-chushki-v-domaten-sos/",
    ingredients: [
      ["peppers", 175, "g"], ["canned_tomatoes", 155, "g"], ["leeks", 40, "g"], ["carrots", 40, "g"],
      ["olives", 25, "g"], ["bread_wholegrain", 85, "g"], ["sunflower_oil", 6, "ml"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 230 °C. Разполовете чушките, махнете семките и наредете половинките с кожата нагоре върху тава. Печете 20–25 минути, докато кожата се надигне и потъмнее на петна. Прехвърлете чушките в купа и похлупете.",
        "Докато чушките се пекат, измийте праза между пластовете и го накълцайте. Настържете моркова и задушете двата зеленчука с олиото и малко вода. Прибавете смачканите домати и оставете да къкрят, докато сосът полепва по лъжицата.",
        "Отстранете костилките на маслините, ако има, и ги нарежете. Обелете чушките и ги добавете в соса заедно с маслините. Загрейте заедно още 3 минути. Препечете хляба и поднесете филиите до чушките, за да загребвате от соса.",
      ],
      en: [
        "Heat the oven to 230°C. Halve and deseed the peppers and place them skin-side up on a tray. Roast for 20–25 minutes until the skins blister and darken in patches. Transfer to a bowl and cover.",
        "While the peppers roast, rinse between the leek layers and chop them finely. Grate the carrot, then soften both vegetables in the oil with a splash of water. Add the crushed tomatoes and simmer until the sauce coats a spoon.",
        "Pit the olives if necessary and slice them. Peel the peppers and lower them into the sauce with the olives. Heat together for another 3 minutes. Toast the bread and serve it alongside the peppers to scoop up the sauce.",
      ],
    },
  },
  {
    id: "lib-bg-plant-stuffed-pumpkin",
    name: { bg: "Пълнена тиква с ориз, печурки и орехи", en: "Pumpkin stuffed with rice, mushrooms and walnuts" },
    meals: ["lunch", "dinner"], prepMinutes: 65, difficulty: "moderate", cuisine: "bulgarian", protein: "veg",
    culinaryReference: "https://www.bonapeti.bg/recepti/palnena-tikva-/",
    ingredients: [
      ["pumpkin", 240, "g"], ["rice", 55, "g"], ["mushrooms", 95, "g"], ["walnuts", 18, "g"],
      ["onions", 30, "g"], ["sunflower_oil", 6, "ml"], ["garlic", 3, "g"], ["salt", 1, "g"],
    ],
    steps: {
      bg: [
        "Загрейте фурната на 200 °C. Нарежете тиквата на дебели парчета с кората и отстранете семките. Издълбайте плитко гнездо във всяко парче, като запазите извадената месеста част. Намажете парчетата с половината олио и печете с кората надолу 25–35 минути, докато почти омекнат.",
        "Междувременно сварете ориза според пакета. Наситнете лука, чесъна и отделената тиква. Нарежете гъбите и ги запечете с останалото олио в широк тиган. Щом течността им се изпари, добавете лука, чесъна, тиквата и солта. Гответе, докато зеленчуците омекнат.",
        "Оставете част от орехите за отгоре, а останалите накълцайте и разбъркайте с ориза и зеленчуците. Напълнете гнездата. Сложете излишната плънка около парчетата с малко вода, за да остане сочна.",
        "Разпределете запазените орехи отгоре и върнете тавата във фурната за 10–15 минути. Тиквата е готова, когато се загребва лесно с лъжица. Поднесете заедно с плънката от тавата.",
      ],
      en: [
        "Heat the oven to 200°C. Cut the pumpkin into thick skin-on pieces and remove the seeds. Scoop a shallow hollow into each piece, saving the flesh. Rub the pieces with half the oil and roast skin-side down for 25–35 minutes until almost tender.",
        "Meanwhile, cook the rice according to its packet. Finely chop the onion, garlic and reserved pumpkin flesh. Slice the mushrooms and brown in the remaining oil in a wide pan. When their liquid evaporates, add the onion, garlic, chopped pumpkin and salt. Cook until tender.",
        "Set aside a few walnuts for the top. Chop the rest and fold into the rice and vegetables. Heap the filling into the hollows. Spoon any extra filling around the pumpkin with a little water to keep it moist.",
        "Scatter the reserved walnuts over the top and return to the oven for 10–15 minutes. The pumpkin is ready when the flesh yields easily to a spoon. Serve with any filling left in the dish.",
      ],
    },
  },
];
