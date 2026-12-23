/**
 * The research queue the blog agents start from. Priority (0-100) follows how often people search for the question
 * worldwide ("how to tell if … is fresh", "how to choose …", "how to store …" are among the most searched food
 * questions). The food agent takes categories in turn (the one with the fewest articles first), so every kind of food
 * gets covered, and inside a category the highest priority first. Each article it writes also proposes the questions
 * readers search next, which join the queue a little lower: the encyclopedia grows where demand is.
 */
export const FOOD_CATEGORY_KEYS = [
  "vegetables", "fruits", "herbs_spices", "grains_bread", "legumes", "nuts_seeds", "dairy", "cheese", "eggs", "meat",
  "poultry", "fish_seafood", "oils_fats", "plant_protein", "baby_food", "frozen_canned", "fermented", "sweeteners",
  "drinks", "condiments",
] as const;
export type FoodCategoryKey = (typeof FOOD_CATEGORY_KEYS)[number];

export interface TopicSeed {
  section: "food" | "tricks";
  category: FoodCategoryKey | null;
  en: string;
  bg: string;
  queries: string[];
  priority: number;
  /** Already covered by a shipped article. */
  writtenAs?: string;
}

const f = (category: FoodCategoryKey, priority: number, en: string, bg: string, ...queries: string[]): TopicSeed =>
  ({ section: "food", category, en, bg, priority, queries: queries.length ? queries : [en, bg] });
const t = (priority: number, en: string, bg: string, ...queries: string[]): TopicSeed =>
  ({ section: "tricks", category: null, en, bg, priority, queries: queries.length ? queries : [en, bg] });

export const TOPIC_SEEDS: TopicSeed[] = [
  f("vegetables", 88, "How to choose and store tomatoes", "Как да изберем и съхраняваме домати"),
  f("vegetables", 80, "How to tell if potatoes are still good (green spots and sprouts)", "Кога картофите още стават за ядене (зелени петна и кълнове)"),
  f("vegetables", 74, "How to keep leafy greens and lettuce fresh longer", "Как зелените салати да издържат по-дълго"),
  f("vegetables", 68, "Seasonal vegetables month by month", "Сезонни зеленчуци месец по месец"),
  f("fruits", 95, "How to tell if an avocado is ripe", "Как да разберем дали авокадото е узряло"),
  { ...f("fruits", 92, "How to choose a ripe watermelon", "Как да изберем узряла диня"), writtenAs: "ripe-watermelon" },
  f("fruits", 84, "Which fruits ripen after picking and which do not", "Кои плодове дозряват след беритбата и кои не"),
  f("fruits", 78, "How to store bananas, apples and berries", "Как да съхраняваме банани, ябълки и горски плодове"),
  f("herbs_spices", 70, "How long do spices last and how to tell if they are stale", "Колко издържат подправките и как да познаем, че са изветрели"),
  f("herbs_spices", 62, "Fresh or dried herbs: when to use which", "Пресни или сушени билки: кога кои"),
  f("herbs_spices", 55, "Salt types explained: sea, rock, iodised", "Видове сол: морска, каменна, йодирана"),
  f("grains_bread", 82, "How to choose wholegrain bread (reading the label)", "Как да изберем пълнозърнест хляб (какво пише на етикета)"),
  f("grains_bread", 72, "How to store bread so it lasts", "Как да съхраняваме хляба, за да издържи"),
  f("grains_bread", 64, "Rice, bulgur, oats: how to store dry grains", "Ориз, булгур, овес: как да съхраняваме сухите храни"),
  f("legumes", 74, "How to cook dried beans and lentils (soaking, timing)", "Как да готвим сух боб и леща (накисване, време)"),
  f("legumes", 63, "Canned or dried legumes: what to check", "Консервирани или сухи бобови: какво да проверим"),
  f("legumes", 55, "Chickpeas: choosing, soaking and storing", "Нахут: избор, накисване и съхранение"),
  f("nuts_seeds", 72, "How to tell if nuts have gone rancid", "Как да познаем гранясали ядки"),
  f("nuts_seeds", 60, "How to store nuts and seeds", "Как да съхраняваме ядки и семена"),
  f("nuts_seeds", 52, "Peanut and tree nut allergy: label words to know", "Алергия към фъстъци и ядки: думите на етикета"),
  f("dairy", 85, "How to read milk labels: fresh, long-life, fat content", "Как да четем етикета на млякото: прясно, трайно, масленост"),
  f("dairy", 76, "How to choose real yoghurt", "Как да изберем истинско кисело мляко"),
  f("dairy", 62, "Use-by vs best-before on dairy", "„Годен до“ и „най-добър до“ при млечните продукти"),
  { ...f("cheese", 80, "Real white brine cheese or an imitation product", "Истинско сирене или имитиращ продукт"), writtenAs: "real-white-cheese" },
  f("cheese", 70, "How to store cheese so it stays fresh", "Как да съхраняваме сиренето и кашкавала"),
  f("cheese", 58, "Hard, soft and brined cheeses explained", "Твърди, меки и саламурени сирена"),
  { ...f("eggs", 95, "How to tell if eggs are fresh", "Как да разпознаем пресни яйца"), writtenAs: "fresh-eggs" },
  f("eggs", 75, "What the codes and grades on eggs mean", "Какво означават кодовете и класовете на яйцата"),
  f("eggs", 60, "How long cooked eggs keep", "Колко издържат сварените яйца"),
  f("meat", 86, "How to tell if minced meat has gone bad", "Как да разберем дали каймата е развалена"),
  f("meat", 78, "How to choose a good cut of beef or pork", "Как да изберем добро парче говеждо или свинско"),
  f("meat", 70, "How to thaw meat safely", "Как да размразяваме месо безопасно"),
  f("meat", 60, "Reading sausage and ham labels (meat content, additives)", "Етикетът на колбасите: месно съдържание и добавки"),
  { ...f("poultry", 90, "Chicken: how to choose and store it safely", "Пилешко месо: как да го изберем и съхраним безопасно"), writtenAs: "safe-chicken" },
  f("poultry", 72, "Fresh or frozen chicken: what to check", "Прясно или замразено пиле: какво да проверим"),
  f("poultry", 60, "Turkey and duck: choosing and cooking temperatures", "Пуйка и патица: избор и температура на готвене"),
  { ...f("fish_seafood", 88, "How to tell if fish is fresh", "Как да познаем прясна риба"), writtenAs: "fresh-fish" },
  f("fish_seafood", 74, "How to choose mussels, shrimp and squid", "Как да изберем миди, скариди и калмари"),
  f("fish_seafood", 64, "Frozen fish: glaze, labels and thawing", "Замразена риба: глазура, етикет и размразяване"),
  { ...f("oils_fats", 82, "How to choose good olive oil", "Как да изберем качествен зехтин"), writtenAs: "good-olive-oil" },
  f("oils_fats", 70, "Sunflower oil, olive oil, butter: which for frying", "Олио, зехтин или масло: кое за пържене"),
  f("oils_fats", 60, "How to tell if oil has gone rancid", "Как да познаем гранясало олио"),
  f("plant_protein", 70, "How to choose and store tofu", "Как да изберем и съхраняваме тофу"),
  f("plant_protein", 60, "Plant proteins for vegetarians: beans, lentils, tofu, seeds", "Растителен протеин за вегетарианци: боб, леща, тофу, семена"),
  f("plant_protein", 52, "Reading the label of plant-based meat alternatives", "Етикетът на растителните заместители на месо"),
  f("baby_food", 80, "First foods for babies: what and when (general guidance)", "Първите храни за бебето: какво и кога (общи насоки)"),
  f("baby_food", 72, "Foods babies should not have before 12 months", "Храни, които бебето не бива да яде преди 12 месеца"),
  f("baby_food", 60, "Choosing ready-made baby food: what the label says", "Готова бебешка храна: какво казва етикетът"),
  f("frozen_canned", 70, "Are frozen vegetables as good as fresh?", "Замразените зеленчуци толкова ли са добри, колкото пресните?"),
  f("frozen_canned", 64, "Dented or bulging cans: when to throw them away", "Смачкани или издути консерви: кога да ги изхвърлим"),
  f("frozen_canned", 56, "Freezer burn: what it is and is it safe", "Изгаряне във фризера: какво е и опасно ли е"),
  f("fermented", 66, "Sauerkraut and pickles: choosing and storing", "Кисело зеле и туршия: избор и съхранение"),
  f("fermented", 58, "Kefir, boza, ayran: what fermented drinks are", "Кефир, боза, айрян: какво са ферментиралите напитки"),
  f("fermented", 50, "Live cultures on the label: what it means", "„Живи култури“ на етикета: какво означава"),
  f("sweeteners", 72, "How to spot hidden sugar on labels", "Как да открием скритата захар на етикета"),
  f("sweeteners", 64, "How to tell real honey (and why not for babies under 1)", "Истински мед: как да го познаем (и защо не за бебета до 1 г.)"),
  f("sweeteners", 52, "Sweeteners explained: stevia, erythritol, sucralose", "Подсладителите: стевия, еритритол, сукралоза"),
  f("drinks", 70, "Juice, nectar, fruit drink: what the names mean", "Сок, нектар, плодова напитка: какво означават имената"),
  f("drinks", 62, "How to store coffee beans and ground coffee", "Как да съхраняваме кафето на зърна и мляно"),
  f("drinks", 56, "Tap, mineral or spring water: the differences", "Чешмяна, минерална или изворна вода: разликите"),
  f("condiments", 62, "Which sauces need the fridge after opening", "Кои сосове трябва да са в хладилника след отваряне"),
  f("condiments", 56, "Lutenitsa and ketchup: reading the label", "Лютеница и кетчуп: какво пише на етикета"),
  f("condiments", 48, "Mustard, mayonnaise, vinegar: how long they last", "Горчица, майонеза, оцет: колко издържат"),

  { ...t(90, "Your fridge has neighbourhoods: where each food belongs", "Хладилникът ти има квартали"), writtenAs: "fridge-zones" },
  { ...t(80, "Treat herbs like a bunch of flowers", "Отнасяй се с билките като с букет цветя"), writtenAs: "herbs-like-flowers" },
  { ...t(78, "The 10-minute Sunday menu plan", "Неделният план за 10 минути"), writtenAs: "ten-minute-sunday-plan" },
  t(85, "Cook once, eat twice: planned leftovers", "Сготви веднъж, яж два пъти: планирани остатъци"),
  t(82, "Kitchen knife tricks that save time", "Трикове с ножа, които пестят време"),
  t(80, "How to stop crying when cutting onions", "Как да не плачеш, докато режеш лук"),
  t(76, "Shopping list tricks: one trip and nothing forgotten", "Трикове със списъка за пазаруване: едно ходене и нищо забравено"),
  t(74, "Freezer tricks: portions, labels and the first-in-first-out rule", "Трикове с фризера: порции, етикети и „първо влязло — първо излязло“"),
  t(72, "Ripen fruit faster with a paper bag", "Как плодовете да узреят по-бързо в хартиен плик"),
  t(70, "Batch cooking basics for busy weeks", "Готвене наведнъж за натоварени седмици"),
  t(68, "Kids in the kitchen: safe jobs by age", "Децата в кухнята: безопасни задачи според възрастта"),
  t(66, "Spice blends you can make at home", "Смеси от подправки, които да направиш у дома"),
  t(64, "How to rescue an over-salted soup", "Как да спасим пресолена супа"),
  t(62, "Zero-waste tricks: peels, stems and stale bread", "Трикове без отпадъци: обелки, стъбла и стар хляб"),
  t(60, "Swap a dish in the app and keep the shopping list right", "Смени ястие в приложението и списъкът остава точен"),
];

/** URL-safe key for a topic, used as the article's translation key. */
export function topicKey(topicEn: string): string {
  return topicEn.toLowerCase().normalize("NFKD").replace(/[^\x00-\x7f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").split("-").slice(0, 9).join("-").slice(0, 80).replace(/-+$/, "");
}

const BG_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya",
};

/** Bulgarian title to a Latin URL slug, using the official streamlined transliteration. */
export function bgSlug(title: string): string {
  return title.toLowerCase().split("").map((ch) => BG_LATIN[ch] ?? ch).join("").normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").split("-").slice(0, 9).join("-").slice(0, 80).replace(/-+$/, "");
}
