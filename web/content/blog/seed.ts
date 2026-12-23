/**
 * The first blog articles, shipped with the site. The blog agent copies them into the database once
 * (backend/scripts/blog/seed.ts, insert-if-missing, so a founder's withdrawal stays withdrawn), and the website shows
 * them directly whenever the database cannot be reached. Same shape as a blog_posts row.
 *
 * Written as original text from the linked public sources (checked on 13 Nov 2026); nothing is copied from them.
 */
type Lang = "bg" | "en";
interface Section { heading: string; paragraphs: string[]; bullets?: string[] }
interface Version { slug: string; title: string; summary: string; key_points: string[]; sections: Section[]; quick_tips: string[]; fun_fact?: string }
interface Source { title: string; url: string; publisher: string }

function article(section: "maintenance" | "tricks" | "food", key: string, publishedAt: string, foodCategory: string | null,
  tags: string[], sources: Source[], versions: Record<Lang, Version>): Record<string, unknown>[] {
  return (["bg", "en"] as const).map((locale) => {
    const v = versions[locale];
    return {
      section, locale, slug: v.slug, translation_key: key, title: v.title, summary: v.summary,
      body: { key_points: v.key_points, sections: v.sections.map((s) => ({ ...s, bullets: s.bullets ?? [] })), quick_tips: v.quick_tips, fun_fact: v.fun_fact ?? null },
      food_category: foodCategory, tags, sources, status: "published", origin: "seed", source_ref: `seed:${key}`, published_at: publishedAt,
    };
  });
}

const EUFIC_FRIDGE: Source = { title: "What foods should (or not) be stored in the fridge?", url: "https://eufic.org/en/food-safety/article/what-foods-should-or-not-be-stored-in-the-fridge", publisher: "EUFIC" };

export const SEED_POSTS: Record<string, unknown>[] = [
  // ------------------------------------------------------------------------------------------------ food
  ...article("food", "fresh-eggs", "2026-11-13T07:10:00Z", "eggs", ["яйца", "eggs", "съхранение"], [
    { title: "How to best store raw and boiled eggs to keep them fresh", url: "https://eufic.org/en/food-safety/article/how-to-best-store-raw-and-boiled-eggs-to-keep-them-fresh-and-prevent-spoilage", publisher: "EUFIC" },
    { title: "Is the appearance of eggs related to food safety?", url: "https://ask.fsis.usda.gov/article/Is-the-appearance-of-eggs-related-to-food-safety", publisher: "USDA FSIS" },
    { title: "Eggs: marketing standards and labelling", url: "https://agriculture.ec.europa.eu/farming/animal-products/eggs_en", publisher: "European Commission" },
  ], {
    bg: {
      slug: "kak-da-razpoznaem-presni-yaitsa", title: "Как да разпознаем пресни яйца",
      summary: "Кодът на черупката, датата, тестът с водата и какво виждаш, когато счупиш яйцето — всичко, което казва колко е свежо.",
      key_points: ["Кодът върху черупката показва начина на отглеждане, държавата и фермата.", "Пукнатите и много мръсните яйца не се купуват.", "Тестът с водата показва възрастта на яйцето, не дали е безопасно."],
      sections: [
        { heading: "Прочети кода на черупката", paragraphs: ["В ЕС всяко яйце за продажба носи печатен код. Първата цифра е начинът на отглеждане: 0 — биологично, 1 — свободно отглеждане, 2 — в обор, 3 — в клетки. Следват двете букви на държавата (BG за България) и номерът на фермата.", "На опаковката е отпечатан срокът на минимална трайност. Избирай кутия с по-далечна дата и я сложи в количката накрая, за да остане по-дълго на хладно."] },
        { heading: "Огледай, преди да купиш", paragraphs: ["Отвори кутията в магазина. Яйце с пукнатина или залепнало за кутията заради счупено съседно яйце остави на рафта — бактериите влизат най-лесно през напукана черупка."] },
        { heading: "Какво виждаш, когато го счупиш", paragraphs: ["Прясното яйце има плътен белтък, който се държи близо до жълтъка, и закръглен жълтък. Мътният белтък е знак за много прясно яйце; с времето белтъкът става бистър и воднист, а жълтъкът — по-плосък.", "Кървавото петънце не означава, че яйцето е развалено. Неприятна миризма или странен цвят обаче означават директно в коша."] },
        { heading: "Тестът с водата", paragraphs: ["Потопи яйцето в чаша студена вода. Прясното ляга на дъното, по-старото се изправя или изплува, защото въздушната камера в него расте с времето.", "Тестът казва само колко е старо яйцето. Пукнато или миришещо яйце не се яде, независимо дали потъва."] },
        { heading: "Как да ги съхраняваш", paragraphs: ["Дръж яйцата в хладилника в оригиналната кутия: тя ги пази от чужди миризми и датата остава пред очите ти. По-добре на рафт, отколкото на вратичката, където температурата скача при всяко отваряне."] },
      ],
      quick_tips: ["Използвай първо по-старите яйца — за печене и за варене.", "Твърдо сварените яйца дръж в хладилника и ги изяж до около седмица.", "Не мий яйцата преди съхранение — правиш черупката по-пропусклива."],
      fun_fact: "По-старите яйца се белят по-лесно след варене: въздушната камера е по-голяма и белтъкът по-малко залепва за черупката.",
    },
    en: {
      slug: "how-to-tell-if-eggs-are-fresh", title: "How to tell if eggs are fresh",
      summary: "The shell code, the date, the water test and what you see when you crack an egg: everything that tells you how fresh it is.",
      key_points: ["The code on the shell shows the farming method, the country and the farm.", "Leave cracked or very dirty eggs on the shelf.", "The water test shows an egg's age, not whether it is safe."],
      sections: [
        { heading: "Read the shell code", paragraphs: ["In the EU every egg sold carries a printed code. The first digit is the farming method: 0 organic, 1 free range, 2 barn, 3 cages. Then come two letters for the country and the farm's number.", "The carton shows the best-before date. Pick a carton with a later date and put it in the trolley last so it stays cool longer."] },
        { heading: "Look before you buy", paragraphs: ["Open the carton in the shop. Leave any cracked egg, or one stuck to the carton by a broken neighbour, on the shelf: bacteria get in most easily through a cracked shell."] },
        { heading: "What you see when you crack it", paragraphs: ["A fresh egg has a thick white that stays close to a rounded yolk. A cloudy white is a sign of a very fresh egg; with time the white turns clear and runny and the yolk flattens.", "A small blood spot does not mean the egg has gone off. An unpleasant smell or odd colour does: throw it away."] },
        { heading: "The water test", paragraphs: ["Put the egg in a glass of cold water. A fresh egg lies on the bottom; an older one stands up or floats because the air cell inside grows over time.", "The test only tells you the egg's age. A cracked or smelly egg should not be eaten whether it sinks or not."] },
        { heading: "How to store them", paragraphs: ["Keep eggs in the fridge in their own carton: it protects them from other smells and keeps the date in view. A shelf is better than the door, where the temperature jumps every time you open it."] },
      ],
      quick_tips: ["Use older eggs first, for baking and boiling.", "Keep hard-boiled eggs in the fridge and eat them within about a week.", "Don't wash eggs before storing them: it makes the shell more porous."],
      fun_fact: "Older eggs are easier to peel after boiling: the air cell is bigger and the white sticks less to the shell.",
    },
  }),

  ...article("food", "ripe-watermelon", "2026-11-13T07:20:00Z", "fruits", ["диня", "watermelon", "плодове"], [
    { title: "How to Choose a Watermelon", url: "https://www.watermelon.org/the-slice/how-to-choose-a-watermelon/", publisher: "National Watermelon Promotion Board" },
    { title: "Selecting and harvesting melons", url: "https://extension.illinois.edu/news-releases/selecting-and-harvesting-melons", publisher: "University of Illinois Extension" },
  ], {
    bg: {
      slug: "kak-da-izberem-uzryala-dinya", title: "Как да изберем узряла диня",
      summary: "Огледай я, вдигни я, обърни я. Трите проверки, които казват повече от почукването.",
      key_points: ["Търси здрава, симетрична диня без натъртвания и разрези.", "Узрялата диня е тежка за размера си.", "Кремаво-жълтото петно отдолу е най-сигурният знак."],
      sections: [
        { heading: "1. Огледай", paragraphs: ["Избери диня с правилна форма — кръгла или равномерно продълговата — без вдлъбнатини, напуквания и меки места. Неправилната форма често означава, че плодът е растял неравномерно."] },
        { heading: "2. Вдигни", paragraphs: ["Динята е предимно вода, затова узрелият плод тежи повече, отколкото очакваш. Сравни две дини с еднакъв размер и вземи по-тежката."] },
        { heading: "3. Обърни", paragraphs: ["Отдолу има петно там, където динята е лежала на земята и е зряла на слънце. Кремаво-жълтото до маслено-жълто петно е добър знак. Бяло или бледозелено петно подсказва, че е брана твърде рано — а динята не дозрява след беритбата."] },
        { heading: "А почукването?", paragraphs: ["Дълбокият, кух звук е любим тест, но е трудно да се чуе разликата в шумен магазин. Използвай го като допълнение към трите проверки, не вместо тях."] },
        { heading: "Вкъщи", paragraphs: ["Цялата диня може да стои на хладно място в кухнята. Измий кората, преди да режеш: ножът пренася всичко от кората към сочната част. Нарязаната диня покрий и я дръж в хладилника, после я изяж до няколко дни."] },
      ],
      quick_tips: ["Тежка + кремаво петно + здрава кора = добър избор.", "Охлади я преди сервиране — по-вкусна е студена.", "Остатъците нарежи на кубчета и замрази за смути."],
      fun_fact: "Около 92% от динята е вода — затова тежестта е толкова добър признак.",
    },
    en: {
      slug: "how-to-choose-a-ripe-watermelon", title: "How to choose a ripe watermelon",
      summary: "Look at it, lift it, turn it over. Three checks that tell you more than knocking on it.",
      key_points: ["Look for a firm, symmetrical melon without bruises or cuts.", "A ripe watermelon is heavy for its size.", "A creamy yellow spot underneath is the surest sign."],
      sections: [
        { heading: "1. Look it over", paragraphs: ["Choose a melon with an even shape, round or evenly oval, without dents, cracks or soft spots. An irregular shape often means it grew unevenly."] },
        { heading: "2. Lift it", paragraphs: ["Watermelon is mostly water, so a ripe one weighs more than you expect. Compare two of the same size and take the heavier one."] },
        { heading: "3. Turn it over", paragraphs: ["Underneath there is a spot where the melon lay on the ground and ripened in the sun. A creamy to buttery yellow spot is a good sign. A white or pale green one suggests it was picked too early, and watermelons do not ripen after picking."] },
        { heading: "What about knocking?", paragraphs: ["A deep, hollow sound is a favourite test, but the difference is hard to hear in a noisy shop. Use it on top of the three checks, not instead of them."] },
        { heading: "At home", paragraphs: ["A whole watermelon can stay in a cool spot in the kitchen. Wash the rind before cutting: the knife carries whatever is on the rind into the flesh. Cover cut watermelon, keep it in the fridge and eat it within a few days."] },
      ],
      quick_tips: ["Heavy + creamy spot + firm rind = a good pick.", "Chill it before serving: it tastes better cold.", "Cube leftovers and freeze them for smoothies."],
      fun_fact: "About 92% of a watermelon is water, which is why weight is such a good clue.",
    },
  }),

  ...article("food", "fresh-fish", "2026-11-13T07:30:00Z", "fish_seafood", ["риба", "fish", "морски дарове"], [
    { title: "Selecting and Serving Fresh and Frozen Seafood Safely", url: "https://www.fda.gov/food/buy-store-serve-safe-food/selecting-and-serving-fresh-and-frozen-seafood-safely", publisher: "U.S. Food and Drug Administration" },
  ], {
    bg: {
      slug: "kak-da-poznaem-pryasna-riba", title: "Как да познаем прясна риба",
      summary: "Нос, очи, пръст и лед: четирите проверки на щанда за риба и как да я пазиш вкъщи.",
      key_points: ["Прясната риба мирише на море, не на „риба“, кисело или амоняк.", "Очите са бистри и лъскави, месото е стегнато.", "Купувай само риба, която стои в хладилна витрина или върху лед."],
      sections: [
        { heading: "Помириши", paragraphs: ["Прясната риба има мек, свеж мирис. Силна „рибна“ миризма, кисел или амонячен дъх означават, че рибата не е прясна."] },
        { heading: "Погледни очите и хрилете", paragraphs: ["При цяла риба очите трябва да са бистри и леко изпъкнали, не мътни и хлътнали. Хрилете са червени, без слуз и неприятна миризма."] },
        { heading: "Натисни леко", paragraphs: ["Месото на прясната риба е стегнато и се връща, когато го натиснеш. Филетата не бива да са потъмнели, изсъхнали или с промяна в цвета по краищата."] },
        { heading: "Замразена риба", paragraphs: ["Не взимай пакет, който е отворен, скъсан или смачкан. Много ледени кристали или скреж в пакета подсказват, че е размразяван и замразяван отново или е стоял дълго."] },
        { heading: "Вкъщи", paragraphs: ["Прибери рибата веднага в хладилника. Ако ще я сготвиш до два дни — дръж я в студената част на хладилника, добре опакована. Ако не — замрази я."] },
      ],
      quick_tips: ["Пазарувай рибата последна и носи хладилна чанта през лятото.", "Мидите трябва да са затворени или да се затворят, щом ги почукаш.", "Размразявай в хладилника, не на плота."],
      fun_fact: "„Рибният“ мирис не е мирисът на прясна риба: той идва от вещества, които се образуват, докато рибата стои.",
    },
    en: {
      slug: "how-to-tell-if-fish-is-fresh", title: "How to tell if fish is fresh",
      summary: "Nose, eyes, fingertip and ice: four checks at the fish counter and how to keep fish at home.",
      key_points: ["Fresh fish smells mild and of the sea, not fishy, sour or of ammonia.", "The eyes are clear and shiny and the flesh is firm.", "Only buy fish kept in a chilled display or on ice."],
      sections: [
        { heading: "Smell it", paragraphs: ["Fresh fish has a mild, fresh smell. A strong fishy, sour or ammonia smell means it is not fresh."] },
        { heading: "Check the eyes and gills", paragraphs: ["On a whole fish the eyes should be clear and slightly bulging, not cloudy and sunken. The gills are red, without slime or a bad smell."] },
        { heading: "Press gently", paragraphs: ["Fresh fish flesh is firm and springs back when pressed. Fillets should not be darkened, dried out or discoloured at the edges."] },
        { heading: "Frozen fish", paragraphs: ["Skip packs that are open, torn or crushed. Lots of ice crystals or frost inside suggest the fish has thawed and refrozen or been stored a long time."] },
        { heading: "At home", paragraphs: ["Put fish in the fridge straight away. If you will cook it within two days, keep it well wrapped in the coldest part of the fridge; otherwise freeze it."] },
      ],
      quick_tips: ["Buy fish last and bring a cool bag in summer.", "Mussels and clams should be closed, or close when tapped.", "Thaw in the fridge, not on the counter."],
      fun_fact: "The fishy smell is not what fresh fish smells like: it comes from compounds that form as fish sits.",
    },
  }),

  ...article("food", "good-olive-oil", "2026-11-13T07:40:00Z", "oils_fats", ["зехтин", "olive oil", "етикет"], [
    { title: "Olive oil: categories and marketing standards", url: "https://agriculture.ec.europa.eu/farming/crops/olive-oil_en", publisher: "European Commission" },
    { title: "Olive oils", url: "https://internationaloliveoil.org/olive-world/olive-oil", publisher: "International Olive Council" },
  ], {
    bg: {
      slug: "kak-da-izberem-kachestven-zehtin", title: "Как да изберем качествен зехтин",
      summary: "Категориите на етикета, произходът, опаковката и защо горчивината и лютивината са добър знак.",
      key_points: ["Първа студено пресована, „екстра върджин“, е най-високата категория.", "Пази зехтина от светлина, топлина и въздух.", "Тъмно стъкло или метална кутия го пазят по-добре от прозрачна бутилка."],
      sections: [
        { heading: "Категориите на етикета", paragraphs: ["В ЕС зехтинът се продава в ясни категории. „Екстра върджин“ е най-високото качество: без дефекти във вкуса, плодов, с киселинност до 0,8%. Следва „върджин“. Продуктът с надпис само „маслиново масло“ е смес от рафиниран и върджин зехтин, а маслото от маслинови кюспета е най-ниската категория."] },
        { heading: "Какво още да прочетеш", paragraphs: ["При екстра върджин и върджин зехтин произходът е задължителен. Защитено наименование за произход (ЗНП) или географско указание (ЗГУ) означава строги правила за мястото и начина на производство. Ако е посочена годината на реколтата, търси най-новата."] },
        { heading: "Опаковката има значение", paragraphs: ["Светлината е най-големият враг на зехтина. Тъмното стъкло и металната кутия го пазят по-добре. Купувай количество, което ще използваш в рамките на няколко седмици след отваряне."] },
        { heading: "Как да го съхраняваш", paragraphs: ["Дръж бутилката затворена, на тъмно и далеч от котлона и фурната. Утайката на дъното при нефилтриран зехтин е естествена и не е признак на разваляне."] },
      ],
      quick_tips: ["Не пази зехтина до печката, колкото и удобно да е.", "Пресипвай от голяма бутилка в малка тъмна шишенца за всеки ден.", "Гранясал мирис, като на стари ядки или пластилин, значи, че зехтинът е остарял."],
      fun_fact: "При официалната дегустация „плодов“, „горчив“ и „лютив“ са положителни качества — лекото щипане в гърлото е признак на свеж екстра върджин зехтин.",
    },
    en: {
      slug: "how-to-choose-good-olive-oil", title: "How to choose good olive oil",
      summary: "The categories on the label, origin, packaging and why bitterness and a peppery kick are good signs.",
      key_points: ["Extra virgin is the highest category.", "Protect olive oil from light, heat and air.", "Dark glass or a tin protects it better than a clear bottle."],
      sections: [
        { heading: "The categories on the label", paragraphs: ["In the EU olive oil is sold in defined categories. Extra virgin is the top quality: no taste defects, fruity, with acidity of at most 0.8%. Virgin comes next. A bottle labelled just \"olive oil\" is a blend of refined and virgin oils, and olive-pomace oil is the lowest category."] },
        { heading: "What else to read", paragraphs: ["For extra virgin and virgin oil the origin must be stated. A protected designation of origin (PDO) or geographical indication (PGI) means strict rules on where and how it is made. If the harvest year is shown, look for the most recent."] },
        { heading: "Packaging matters", paragraphs: ["Light is olive oil's worst enemy. Dark glass and tins protect it better. Buy an amount you will use within a few weeks of opening."] },
        { heading: "How to store it", paragraphs: ["Keep the bottle closed, in the dark and away from the hob and oven. Sediment at the bottom of unfiltered oil is natural and not a sign of spoilage."] },
      ],
      quick_tips: ["Don't keep olive oil next to the stove, however handy it is.", "Decant from a big bottle into a small dark one for everyday use.", "A rancid smell, like old nuts or crayons, means the oil is past its best."],
      fun_fact: "In official tastings \"fruity\", \"bitter\" and \"pungent\" are positive attributes: a slight tickle in the throat is a sign of fresh extra virgin oil.",
    },
  }),

  ...article("food", "real-white-cheese", "2026-11-13T07:50:00Z", "cheese", ["сирене", "cheese", "етикет"], [
    { title: "БАБХ: Как да разпознаем имитиращите продукти, съдържащи в състава си мляко", url: "https://agro.bg/novini/proizvodstvo-i-prerabotka/babh-kak-da-razpoznaem-imitirashtite-produkti-sadarzhashti-v-sastava-si-mlyako/", publisher: "Agro.bg (по информация на БАБХ)" },
    { title: "Как да разпознаем имитиращите от млечните продукти", url: "https://www.vesti.bg/bulgaria/kak-da-razpoznaem-imitirashtite-ot-mlechnite-produkti-6208976", publisher: "Vesti.bg" },
    { title: "Food information to consumers: EU labelling rules", url: "https://food.ec.europa.eu/food-safety/labelling-and-nutrition/food-information-consumers-legislation_en", publisher: "European Commission" },
  ], {
    bg: {
      slug: "istinsko-sirene-ili-imitirasht-produkt", title: "Истинско сирене или имитиращ продукт?",
      summary: "Как да прочетеш етикета на бялото саламурено сирене и защо името и съставът казват повече от вкуса.",
      key_points: ["Името на продукта и съставът на етикета са най-сигурната проверка.", "Имитиращите продукти съдържат растителни мазнини вместо млечна мазнина и трябва да са обозначени така.", "Вкъщи разликата трудно се хваща — разчитай на етикета."],
      sections: [
        { heading: "Започни от името", paragraphs: ["Истинското бяло саламурено сирене се продава с това име. Продукт с растителни мазнини не може да се нарича сирене и трябва ясно да е обозначен като имитиращ продукт. Сирене с повече вода носи наименованието „саламурено сирене с повишено водно съдържание“ и посочва процента."] },
        { heading: "После съставът", paragraphs: ["В сиренето има мляко, сол, закваска и ензим за сирене (понякога и калциев хлорид). Ако в състава видиш растителна мазнина, палмово масло или нишесте, това не е сирене."] },
        { heading: "На щанда за насипно", paragraphs: ["При продажба на килограм информацията трябва да е изписана до продукта. Попитай продавача за наименованието и състава, ако не ги виждаш."] },
        { heading: "Съхранение", paragraphs: ["Дръж сиренето в саламурата, в затворен съд в хладилника. Ако саламурата е малко, добави леко подсолена преварена и охладена вода."] },
      ],
      quick_tips: ["Име + състав: двете проверки отнемат 10 секунди.", "При съмнение снимай етикета и сравни у дома.", "В КоШиЯм можеш да маркираш продукти, които не харесваш, и да не ги виждаш в менюто."],
      fun_fact: "Експерти по контрол на храните казват, че у дома имитиращият продукт трудно се различава по вид — затова етикетът е най-добрият ти инструмент.",
    },
    en: {
      slug: "bulgarian-white-cheese-real-or-imitation", title: "White brine cheese: real cheese or an imitation?",
      summary: "How to read the label of Bulgarian-style white brine cheese and why the name and the ingredients say more than the taste.",
      key_points: ["The product name and the ingredients are the surest check.", "Imitation products use vegetable fats instead of milk fat and must say so.", "At home the difference is hard to spot, so trust the label."],
      sections: [
        { heading: "Start with the name", paragraphs: ["Real white brine cheese is sold under that name. A product made with vegetable fats may not be called cheese and must be clearly labelled as an imitation product. In Bulgaria, cheese with extra water is named as such and states its water percentage."] },
        { heading: "Then the ingredients", paragraphs: ["Cheese contains milk, salt, starter culture and rennet (sometimes calcium chloride). If you see vegetable fat, palm oil or starch, it is not cheese."] },
        { heading: "At the deli counter", paragraphs: ["When cheese is sold by weight, the information must be displayed next to it. Ask for the name and ingredients if you cannot see them."] },
        { heading: "Storage", paragraphs: ["Keep the cheese in its brine, in a closed container in the fridge. If there is little brine, top it up with lightly salted boiled and cooled water."] },
      ],
      quick_tips: ["Name + ingredients: the two checks take ten seconds.", "If in doubt, photograph the label and compare at home.", "In KoShiYam you can mark foods you dislike so they stay off your menu."],
      fun_fact: "Food-control experts say an imitation product is hard to tell apart by look at home, which is why the label is your best tool.",
    },
  }),

  ...article("food", "safe-chicken", "2026-11-13T08:00:00Z", "poultry", ["пилешко", "chicken", "безопасност"], [
    { title: "Chicken and Food Poisoning", url: "https://cdc.gov/foodsafety/chicken.html", publisher: "CDC" },
    { title: "Should I wash chicken or other poultry before cooking?", url: "https://ask.fsis.usda.gov/article/Should-I-wash-chicken-or-other-poultry-before-cooking", publisher: "USDA FSIS" },
    { title: "Chicken from Farm to Table", url: "https://fsis.usda.gov/food-safety/safe-food-handling-and-preparation/poultry/chicken-farm-table", publisher: "USDA FSIS" },
    { title: "Campylobacter retail chicken survey", url: "https://food.gov.uk/news-alerts/news/publication-of-year-4-campylobacter-retail-chicken-survey", publisher: "Food Standards Agency (UK)" },
  ], {
    bg: {
      slug: "pileshko-meso-izbor-i-sahranenie", title: "Пилешко месо: как да го изберем и съхраним безопасно",
      summary: "От щанда до тигана: какво да провериш, къде да го сложиш в хладилника и защо не се мие под чешмата.",
      key_points: ["Купувай го накрая и го дръж отделно от готовите храни.", "Не мий суровото пиле — водата разпръсква бактерии.", "Готово е, когато в най-дебелата част е поне 74 °C."],
      sections: [
        { heading: "В магазина", paragraphs: ["Провери датата „използвай до“ и дали опаковката е цяла и студена. Месото е розово, без сив оттенък, лепкавост или неприятна миризма. Сложи го в отделна торбичка, за да не протече върху другите покупки."] },
        { heading: "В хладилника", paragraphs: ["Суровото пиле стои на най-долния рафт, в затворен съд или добре опаковано, за да не капе върху други храни. Сготви го или го замрази до един-два дни."] },
        { heading: "Защо не се мие", paragraphs: ["Измиването не убива бактериите, а ги разпръсква с пръските по мивката, плота и близките храни. Доброто сготвяне ги унищожава. Ако все пак си го измил, почисти и дезинфекцирай мивката и плота веднага."] },
        { heading: "Докато готвиш", paragraphs: ["Ползвай отделна дъска и нож за сурово месо. Мий ръцете си със сапун поне 20 секунди, след като докоснеш суровото пиле. Размразявай в хладилника, не на плота."] },
        { heading: "Кога е готово", paragraphs: ["Цветът лъже. Сигурният начин е термометър: поне 74 °C в най-дебелата част, без да опира в костта."] },
      ],
      quick_tips: ["С кухненски термометър знаеш кога пилето е готово, без да гадаеш.", "Сготвеното пиле прибери в хладилника до два часа.", "Остатъците ги затопли добре, докато станат горещи навсякъде."],
      fun_fact: "Бактерията кампилобактер, която често се среща по суровото пиле, се унищожава напълно при правилно сготвяне — затова термометърът е по-важен от мивката.",
    },
    en: {
      slug: "chicken-how-to-choose-and-store-safely", title: "Chicken: how to choose and store it safely",
      summary: "From the counter to the pan: what to check, where it goes in the fridge and why it does not go under the tap.",
      key_points: ["Buy it last and keep it apart from ready-to-eat food.", "Don't wash raw chicken: the water spreads bacteria.", "It is done when the thickest part reaches at least 74 °C (165 °F)."],
      sections: [
        { heading: "In the shop", paragraphs: ["Check the use-by date and that the pack is intact and cold. The meat should be pink, without a grey tinge, stickiness or a bad smell. Put it in a separate bag so it cannot leak onto other shopping."] },
        { heading: "In the fridge", paragraphs: ["Raw chicken goes on the bottom shelf, in a closed container or well wrapped so it cannot drip onto other food. Cook or freeze it within one to two days."] },
        { heading: "Why not wash it", paragraphs: ["Washing does not kill bacteria; it splashes them onto the sink, the counter and nearby food. Proper cooking destroys them. If you did wash it, clean and disinfect the sink and counter straight away."] },
        { heading: "While cooking", paragraphs: ["Use a separate board and knife for raw meat. Wash your hands with soap for at least 20 seconds after touching raw chicken. Thaw it in the fridge, not on the counter."] },
        { heading: "When is it done", paragraphs: ["Colour can mislead. The sure way is a thermometer: at least 74 °C (165 °F) in the thickest part, not touching the bone."] },
      ],
      quick_tips: ["With a kitchen thermometer you know when the chicken is done, without guessing.", "Refrigerate cooked chicken within two hours.", "Reheat leftovers until they are steaming hot all the way through."],
      fun_fact: "Campylobacter, a bacterium often found on raw chicken, is destroyed completely by proper cooking, which is why the thermometer matters more than the sink.",
    },
  }),

  // ------------------------------------------------------------------------------------------------ tricks
  ...article("tricks", "fridge-zones", "2026-11-13T08:10:00Z", null, ["хладилник", "fridge", "съхранение"], [
    EUFIC_FRIDGE,
    { title: "Chilling", url: "https://www.food.gov.uk/safety-hygiene/chilling", publisher: "Food Standards Agency (UK)" },
    { title: "Seven ways to keep the food in your fridge fresher for longer", url: "https://lovefoodhatewaste.com/article/love-your-fridge-and-waste-less", publisher: "Love Food Hate Waste" },
  ], {
    bg: {
      slug: "hladilnikat-ima-zoni", title: "Хладилникът ти има квартали. Настани храната правилно",
      summary: "Вратичката е най-топлият квартал, долният рафт е за суровото месо, а чекмеджетата — за зеленчуците. Кратък пътеводител за по-дълго свежа храна.",
      key_points: ["Дръж хладилника на около 4 °C и провери с термометър.", "Суровото месо и рибата — най-долу, затворени.", "Вратичката е най-топла: там са соковете и сосовете."],
      sections: [
        { heading: "Добре дошли в квартал „Вратичка“", paragraphs: ["Това е най-топлото място: при всяко отваряне влиза топъл въздух. Идеално е за сокове, сосове и бутилки, но не и за млякото, което трае повече на рафт."] },
        { heading: "Горните и средните рафтове", paragraphs: ["Тук живеят готовите храни: остатъци от вечерята в затворени кутии, отворени млечни продукти, сирена, колбаси. Отвореното слагай отпред, за да го изядеш първо."] },
        { heading: "Долният рафт — само за сурово", paragraphs: ["Суровото месо, птиците и рибата стоят най-долу, в опаковката си или в затворен съд. Така нищо не прокапва върху готовата храна."] },
        { heading: "Чекмеджетата", paragraphs: ["Зеленчуците и плодовете обичат малко по-високата влажност там. Дръж ги отделно от суровото месо."] },
        { heading: "Не го претъпквай", paragraphs: ["Въздухът трябва да циркулира, за да охлажда равномерно. Претъпканият хладилник е по-топъл, отколкото показва настройката."] },
      ],
      quick_tips: ["Термометърът за хладилник е най-лесното подобрение в кухнята.", "Остави горещата храна да изстине до около час, преди да я прибереш.", "Веднъж седмично — бърз преглед: какво трябва да се изяде първо?"],
      fun_fact: "Хлябът не обича хладилника — там остарява по-бързо. Най-добре е на сухо и хладно, а ако няма да го изядеш скоро, във фризера.",
    },
    en: {
      slug: "your-fridge-has-neighbourhoods", title: "Your fridge has neighbourhoods. Seat the food right",
      summary: "The door is the warmest neighbourhood, the bottom shelf is for raw meat and the drawers for vegetables. A short guide to food that stays fresh longer.",
      key_points: ["Keep the fridge at about 4 °C (40 °F) and check it with a thermometer.", "Raw meat and fish go at the bottom, sealed.", "The door is warmest: juices and sauces live there."],
      sections: [
        { heading: "Welcome to Door Street", paragraphs: ["The warmest spot: warm air rushes in every time you open it. Perfect for juices, sauces and bottles, but not for milk, which keeps better on a shelf."] },
        { heading: "Top and middle shelves", paragraphs: ["Ready-to-eat food lives here: last night's leftovers in closed boxes, opened dairy, cheese, cooked meats. Put opened things at the front so you eat them first."] },
        { heading: "The bottom shelf: raw only", paragraphs: ["Raw meat, poultry and fish stay at the bottom, in their packs or a sealed container, so nothing drips onto ready-to-eat food."] },
        { heading: "The drawers", paragraphs: ["Vegetables and fruit like the slightly higher humidity there. Keep them apart from raw meat."] },
        { heading: "Don't overfill it", paragraphs: ["Air has to circulate to cool evenly. A crammed fridge is warmer than its setting suggests."] },
      ],
      quick_tips: ["A fridge thermometer is the easiest kitchen upgrade.", "Let hot food cool for up to about an hour before putting it away.", "Once a week, a quick check: what needs eating first?"],
      fun_fact: "Bread does not like the fridge: it goes stale faster there. A cool, dry place is best, or the freezer if you won't eat it soon.",
    },
  }),

  ...article("tricks", "herbs-like-flowers", "2026-11-13T08:20:00Z", null, ["билки", "herbs", "без разхищение"], [
    { title: "Local residents learn about food preservation and cooking with herbs", url: "https://extension.illinois.edu/news-releases/local-residents-learn-about-food-preservation-and-cooking-herbs", publisher: "University of Illinois Extension" },
    { title: "Harvesting and Preserving Herbs and Spices", url: "https://ucanr.edu/sites/default/files/2020-10/337969.pdf", publisher: "University of California ANR" },
    { title: "Freezing Herbs", url: "https://extension.psu.edu/freezing-herbs/", publisher: "Penn State Extension" },
    { title: "Culinary Herbs", url: "https://ucanr.edu/media/331505", publisher: "University of California ANR" },
  ], {
    bg: {
      slug: "bilkite-kato-buket", title: "Отнасяй се с билките като с букет цветя",
      summary: "Магданозът и копърът изкарват седмица, ако им подариш чаша вода. Плюс трикът с формичките за лед.",
      key_points: ["Меките билки стоят като букет — в чаша вода в хладилника.", "Твърдите билки — увити в леко влажна хартия.", "Излишното замрази във формички за лед."],
      sections: [
        { heading: "Букетът в хладилника", paragraphs: ["Подрежи стъблата на магданоза, копъра или кориандъра, сложи ги в чаша или буркан с малко вода и покрий отгоре свободно с торбичка. Така изкарват седмица и повече. Сменяй водата през ден-два."] },
        { heading: "Босилекът е капризен", paragraphs: ["Много готвачи го държат на плота, като букет, защото на студено листата му потъмняват."] },
        { heading: "Розмарин и мащерка", paragraphs: ["Твърдите билки увий в леко навлажнена хартиена кърпа и ги сложи в кутия в хладилника."] },
        { heading: "Ледените кубчета", paragraphs: ["Остана ли ти повече, нарежи билките, сложи по лъжица във формичка за лед, налей вода и замрази. Пусни кубчето направо в супата или соса."] },
      ],
      quick_tips: ["Не мий билките, преди да ги прибереш — измий ги точно преди употреба.", "Вехнещ магданоз? 10 минути в ледена вода и се съживява.", "Сушените билки са по-силни: сложи около една трета от количеството на пресните."],
      fun_fact: "Сушените билки са около 3–4 пъти по-силни от пресните, защото водата е изпарена, а ароматът — остава.",
    },
    en: {
      slug: "treat-herbs-like-flowers", title: "Treat your herbs like a bunch of flowers",
      summary: "Parsley and dill last a week if you give them a glass of water. Plus the ice-cube-tray trick.",
      key_points: ["Soft herbs stand like a bouquet, in a glass of water in the fridge.", "Woody herbs go wrapped in slightly damp paper.", "Freeze extras in ice cube trays."],
      sections: [
        { heading: "The bouquet in the fridge", paragraphs: ["Trim the stems of parsley, dill or coriander, stand them in a glass or jar with a little water and cover the tops loosely with a bag. They last a week or more. Change the water every day or two."] },
        { heading: "Basil is fussy", paragraphs: ["Many cooks keep it on the counter like a bouquet, because its leaves darken in the cold."] },
        { heading: "Rosemary and thyme", paragraphs: ["Wrap woody herbs in a slightly damp paper towel and keep them in a box in the fridge."] },
        { heading: "Herb ice cubes", paragraphs: ["Got too much? Chop the herbs, put a spoonful in each section of an ice cube tray, top up with water and freeze. Drop a cube straight into soups and sauces."] },
      ],
      quick_tips: ["Don't wash herbs before storing them; wash them just before use.", "Wilted parsley? Ten minutes in ice water revives it.", "Dried herbs are stronger: use about a third of the fresh amount."],
      fun_fact: "Dried herbs are about three to four times stronger than fresh ones: the water is gone, the flavour stays.",
    },
  }),

  ...article("tricks", "ten-minute-sunday-plan", "2026-11-13T08:30:00Z", null, ["КоШиЯм", "app", "планиране"], [], {
    bg: {
      slug: "nedelniyat-plan-za-10-minuti", title: "Неделният план за 10 минути (и седмица без „Ко ши ям?“)",
      summary: "Как да подредиш цялата седмица с КоШиЯм, докато изстине кафето: меню с рецепти, размяна на ястия и списък, който сам се събира.",
      key_points: ["Настрой домакинството веднъж — после само преглеждаш.", "Не ти харесва ястие? Смени го с ново или със своя рецепта.", "Списъкът за пазаруване се събира сам от рецептите."],
      sections: [
        { heading: "Минута 1–2: веднъж завинаги", paragraphs: ["В настройките въведи хората вкъщи, децата и възрастта им, режима на хранене и алергиите. Добави любимите продукти и тези, които не искате — менюто се съобразява с тях."] },
        { heading: "Минута 3–5: менюто", paragraphs: ["Създай менюто за седмицата — ти избираш за колко дни и по колко хранения на ден. Порциите са съобразени с целта ти: балансирано меню, отслабване или качване на тегло."] },
        { heading: "Минута 6–7: размяна", paragraphs: ["Ястие, което не ти се яде тази седмица, сменяш с едно докосване — с ново предложение или с рецепта от твоята книга. Харесаните ястия закачи в книгата за следващия път."] },
        { heading: "Минута 8–10: списъкът", paragraphs: ["Отвори списъка за пазаруване: продуктите от всички рецепти са събрани на едно място, с количествата за твоето домакинство. Отмятай ги, докато пазаруваш."] },
      ],
      quick_tips: ["Сложи напомняне за неделя сутрин — навикът прави половината работа.", "Отпечатай менюто или го отвори на телефона — запазеното меню се вижда и без интернет.", "Децата имат собствено мнение? Отбележи какво не ядат — изчезва от общите ястия."],
      fun_fact: "Изследванията за хранителните отпадъци сочат планирането на покупките като един от най-лесните начини да изхвърляме по-малко храна.",
    },
    en: {
      slug: "the-ten-minute-sunday-plan", title: "The 10-minute Sunday plan (and a week without \"what's for dinner?\")",
      summary: "How to plan the whole week with KoShiYam before your coffee cools: a menu with recipes, meal swaps and a shopping list that writes itself.",
      key_points: ["Set up your household once; after that you only review.", "Don't fancy a dish? Swap it for a new one or your own recipe.", "The shopping list builds itself from the recipes."],
      sections: [
        { heading: "Minutes 1–2: once and for all", paragraphs: ["In settings, enter the people at home, the children and their ages, your diet and allergies. Add your favourite foods and the ones you do not want: the menu takes them into account."] },
        { heading: "Minutes 3–5: the menu", paragraphs: ["Create the week's menu: you choose how many days and how many meals a day. Portions follow your goal: a balanced menu, losing weight or gaining weight."] },
        { heading: "Minutes 6–7: swaps", paragraphs: ["A dish you don't feel like this week is one tap away from a new suggestion or a recipe from your book. Pin the ones you love to the book for next time."] },
        { heading: "Minutes 8–10: the list", paragraphs: ["Open the shopping list: the ingredients from every recipe are added up in one place, with amounts for your household. Tick them off as you shop."] },
      ],
      quick_tips: ["Set a Sunday-morning reminder: the habit does half the work.", "Print the menu or open it on your phone: a saved menu is available offline too.", "Kids with opinions? Mark what they won't eat and it leaves the shared dishes."],
      fun_fact: "Food-waste research points to planning your shopping as one of the easiest ways to throw away less food.",
    },
  }),

  // ------------------------------------------------------------------------------------------------ maintenance
  ...article("maintenance", "release-recipes-only", "2026-12-21T09:00:00Z", null, ["improvement", "меню", "рецепти"], [], {
    bg: {
      slug: "koshiyam-veche-e-samo-za-menyuta-i-retsepti", title: "КоШиЯм вече е само за менюта и рецепти",
      summary: "Сайтът вече прави едно нещо: меню с рецепти според това, което домакинството ти иска. Цените, магазините, брошурите, картите за лоялност и бюджетът са премахнати.",
      key_points: ["Казваш кой ще яде, за колко дни и как се храните — получаваш меню с рецепти.", "Списъкът за пазаруване показва продуктите и количествата, без цени и без магазини.", "Смяната на ястие, книгата с рецепти, менюто без интернет и печатът остават."],
      sections: [
        { heading: "Какво прави КоШиЯм сега", paragraphs: ["В настройките казваш кой ще яде — възрастни и деца, за колко дни и по колко хранения на ден, как се храните, кои продукти обичате и кои не искате, каква е целта и какъв вид меню предпочитате. КоШиЯм съставя меню с рецепти: съставки с количества и стъпки за готвене.", "Към менюто има списък на продуктите от всички рецепти, с количествата за твоето домакинство."] },
        { heading: "Какво премахнахме", paragraphs: ["Премахнати са цените на продуктите, изборът на магазини и търсенето на магазини наблизо, седмичните брошури, картите за лоялност, бюджетът, списъкът „какво имам вкъщи“ и търсенето на продукти в онлайн магазини. Менюто вече не зависи от промоции и от бюджет."] },
        { heading: "Какво остава", paragraphs: ["Смяната на ястие с ново предложение или с рецепта от твоята книга, книгата с рецепти, менютата за бебета и малки деца, споделянето на менюто с домакинството, менюто без интернет и печатът работят както досега."] },
        { heading: "Запазените данни и приложението за Android", paragraphs: ["Данните, въведени преди — избрани магазини, карти за лоялност, продукти вкъщи и бюджет — остават в профила ти, докато не изтриеш профила или не поискаш да ги изтрием. Сайтът вече не ги показва и не ги използва. Как да поискаш изтриване е описано в Политиката за поверителност.", "Версия 1.4.0 на приложението за Android още показва екраните за магазини, бюджет и карти до следващото си обновяване. Менюто в приложението вече се съставя по същия начин, както в сайта."] },
      ],
      quick_tips: ["Отвори „Настройки“ и прегледай любимите продукти и тези, които не искате — менюто се съобразява с тях.", "Не ти допада ястие? Смени го — списъкът се обновява сам."],
    },
    en: {
      slug: "koshiyam-is-now-for-menus-and-recipes-only", title: "KoShiYam is now for menus and recipes only",
      summary: "The site now does one thing: a menu with recipes built on what your household wants. Prices, shops, brochures, loyalty cards and the budget have been removed.",
      key_points: ["Say who is eating, for how many days and how you eat, and get a menu with recipes.", "The shopping list shows ingredients and amounts, with no prices and no shops.", "Meal swaps, the recipe book, the offline menu and printing stay."],
      sections: [
        { heading: "What KoShiYam does now", paragraphs: ["In settings you say who is eating (adults and children), for how many days and how many meals a day, how you eat, which foods you like and which you do not want, your goal and the kind of menu you prefer. KoShiYam builds a menu with recipes: ingredients with amounts and cooking steps.", "The menu comes with a list of the ingredients from every recipe, with amounts for your household."] },
        { heading: "What we removed", paragraphs: ["Product prices, choosing shops and finding shops nearby, the weekly brochures, loyalty cards, the budget, the \"what I have at home\" list and product search in online shops have been removed. The menu no longer depends on offers or on a budget."] },
        { heading: "What stays", paragraphs: ["Swapping a dish for a new suggestion or a recipe from your book, the recipe book, the menus for babies and toddlers, sharing the menu with your household, the offline menu and printing work as before."] },
        { heading: "Saved data and the Android app", paragraphs: ["Data you entered earlier (chosen shops, loyalty cards, foods at home and the budget) stays in your account until you delete the account or ask us to delete it. The website no longer shows or uses it. The Privacy Policy explains how to ask for deletion.", "Version 1.4.0 of the Android app still shows the screens for shops, the budget and cards until its next update. The menu you get in the app is now built the same way as on the website."] },
      ],
      quick_tips: ["Open Settings and review your favourite foods and the ones you do not want: the menu takes them into account.", "Don't fancy a dish? Swap it and the list updates itself."],
    },
  }),

  ...article("maintenance", "release-blog-download-page", "2026-11-13T05:00:00Z", null, ["feature", "блог", "android"], [], {
    bg: {
      slug: "nov-blog-stranitsa-za-izteglyane-i-oshte", title: "Нов блог с три раздела, страница за изтегляне и още",
      summary: "Блогът вече има раздели „Поддръжка и промени“, „Трикове“ и „Познай храната“, приложението се изтегля от всяка страница, а забравената парола работи и на английски.",
      key_points: ["Три раздела в блога, поддържани от агенти, с източници към всяка статия.", "Бутон „Изтегли“ във всяка страница и отделна страница за изтегляне с QR код.", "Възстановяване на парола и на английски, и по-полезна страница при грешен адрес."],
      sections: [
        { heading: "Блогът", paragraphs: ["„Поддръжка и промени“ обяснява на разбираем език всяка промяна в приложението. „Трикове“ събира забавни кухненски хитрини, а „Познай храната“ е енциклопедия за избора на качествена храна — от зеленчуци и плодове до риба, месо и млечни продукти, с филтър по 20 категории.", "Статиите се пишат от агенти по надеждни източници, които са посочени накрая. Публикува се само статия, която мине автоматичните проверки за безопасност; останалите се преглеждат от човек."] },
        { heading: "Изтегли приложението отвсякъде", paragraphs: ["В горната лента на всяка страница вече има бутон „Изтегли“. Новата страница за изтегляне показва версията, размера, изискването за Android 8.0 или по-нов, контролната сума на файла и QR код, който можеш да сканираш от компютъра с телефона."] },
        { heading: "Профил и навигация", paragraphs: ["Ако поискаш нова парола от английската версия на сайта, линкът от имейла вече отваря страница на английски. При грешен адрес виждаш полезна страница с връзки към началото, блога и изтеглянето."] },
      ],
      quick_tips: ["Абонирай се за блога чрез RSS, за да не пропуснеш новите статии.", "Отвори „Познай храната“ и избери категория, за да видиш само нея."],
    },
    en: {
      slug: "new-blog-download-page-and-more", title: "A new three-section blog, a download page and more",
      summary: "The blog now has Maintenance & changes, Tricks and Know your food; the app can be downloaded from every page; and password reset works in English too.",
      key_points: ["Three blog sections kept up to date by agents, with sources for every article.", "A Download button on every page and a download page with a QR code.", "Password reset in English and a more helpful page for wrong addresses."],
      sections: [
        { heading: "The blog", paragraphs: ["Maintenance & changes explains every change to the app in plain words. Tricks collects fun kitchen tricks, and Know your food is an encyclopedia for choosing quality food, from vegetables and fruit to fish, meat and dairy, with a filter for 20 categories.", "Articles are written by agents from trusted sources, listed at the end. An article is published only if it passes the automatic safety checks; the rest are reviewed by a person."] },
        { heading: "Download the app from anywhere", paragraphs: ["Every page now has a Download button in the top bar. The new download page shows the version, the size, the Android 8.0 or later requirement, the file's checksum and a QR code you can scan from your computer with your phone."] },
        { heading: "Account and navigation", paragraphs: ["If you ask for a new password on the English site, the email link now opens an English page. A wrong address shows a helpful page with links to the home page, the blog and the download."] },
      ],
      quick_tips: ["Subscribe to the blog via RSS so you never miss a new article.", "Open Know your food and pick a category to see only that."],
    },
  }),

  ...article("maintenance", "release-menu-goals-children-recipe-book", "2026-11-13T03:05:00Z", null, ["feature", "меню", "деца"], [], {
    bg: {
      slug: "novo-menyu-tseli-detski-menyuta-kniga-s-retsepti", title: "Ново: меню по цел, детски менюта и книга с рецепти",
      summary: "Най-голямото обновление досега: менюто следва целта ти, бебетата и малките деца получават свои менюта, а книгата с рецепти приема връзки от интернет.",
      key_points: ["Избираш цел: балансирано, отслабване или качване на тегло.", "Отделни менюта за бебета (6–11 месеца) и малки деца (1–2 години).", "Рецепти от връзка, лични рецепти и смяна на ястие с рецепта от книгата."],
      sections: [
        { heading: "Менюто следва целта ти", paragraphs: ["Порциите за възрастните се съобразяват с целта, а стилът може да е балансиран, с по-малко захар или с повече витамини. Тофу вече се появява само ако го искаш или ако храненето ти е вегетарианско или веганско."] },
        { heading: "Децата", paragraphs: ["За бебета до 6 месеца не се планира твърда храна. От 6 до 11 месеца има бебешко меню, от 1 до 2 години — меню за малки деца, а от 3 години нагоре децата ядат от общите ястия с подходяща порция. Можеш да отбележиш и какво децата не ядат."] },
        { heading: "Книгата с рецепти", paragraphs: ["Записвай свои рецепти, закачай харесаните от менюто и постави връзка към рецепта от интернет — тя се подрежда автоматично. Ястие от менюто можеш да смениш с ново предложение или с рецепта от книгата."] },
        { heading: "Профил и плащания", paragraphs: ["Проверени и довършени са входът, входът с Google, регистрацията, забравената парола, смяната на имейл и парола, изходът, абонаментът и прекратяването му."] },
      ],
      quick_tips: ["Отвори Настройки, за да избереш цел и стил на менюто.", "Добави възрастта на децата в месеци за най-точно меню."],
    },
    en: {
      slug: "new-menu-goals-children-menus-recipe-book", title: "New: menus by goal, children's menus and a recipe book",
      summary: "Our biggest update yet: the menu follows your goal, babies and toddlers get their own menus and the recipe book accepts links from the web.",
      key_points: ["Pick a goal: balanced, lose weight or gain weight.", "Separate menus for babies (6–11 months) and toddlers (1–2 years).", "Recipes from a link, your own recipes and swapping a dish for one from your book."],
      sections: [
        { heading: "The menu follows your goal", paragraphs: ["Adult portions follow your goal, and the style can be balanced, lower in sugar or richer in vitamins. Tofu now appears only if you want it or if you eat vegetarian or vegan."] },
        { heading: "Children", paragraphs: ["No solid food is planned for babies under 6 months. From 6 to 11 months there is a baby menu, from 1 to 2 years a toddler menu, and from 3 years children eat the family dishes in a suitable portion. You can also mark what the children won't eat."] },
        { heading: "The recipe book", paragraphs: ["Save your own recipes, pin dishes you liked from the menu and paste a link to a recipe on the web: it is laid out automatically. Any dish on the menu can be swapped for a new suggestion or a recipe from your book."] },
        { heading: "Account and payments", paragraphs: ["Sign-in, Google sign-in, sign-up, forgotten password, changing email and password, sign-out, subscribing and cancelling were checked and finished."] },
      ],
      quick_tips: ["Open Settings to choose your menu goal and style.", "Add children's ages in months for the most accurate menu."],
    },
  }),
];
