import type { Lang } from "@/lib/legal";
import { SavingsCalculator } from "./SavingsCalculator";
import { legalHref } from "./SiteShell";

// Until the app is on Google Play, the button downloads the test APK hosted with the site.
// With every new app version: replace public/download/koshiyam.apk and update these two lines
// (the version in the link makes browsers and the CDN fetch the new file at once).
const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL || "";
const APK_VERSION = "1.3.6";
const APK_SIZE_MB = 8;
const APK_URL = `/download/koshiyam.apk?v=${APK_VERSION}`;

const COPY = {
  bg: {
    title: "Седмично меню от промоциите в твоя магазин",
    lead: "КоШиЯм събира актуалните цени на Lidl, Kaufland, BILLA, T Market, Fantastico, CBA, METRO и други вериги близо до теб и съставя меню и списък за пазаруване за твоя бюджет, семейство и алергии.",
    cta: "Изтегли за Android",
    apkNote: `Тестова версия ${APK_VERSION} (APK, ${APK_SIZE_MB} MB). При инсталиране разрешете „инсталиране от неизвестни източници“.`,
    secondary: "Как работи",
    receipt: "Примерна сметка · 2 възрастни + 1 дете · 7 дни",
    lines: [["Пилешко филе · Lidl Варна", "2 × 5,29 €", "promo"], ["Кромид лук 2 кг · Kaufland", "1,49 €", ""], ["Бяло сирене БДС 400 г", "4,49 €", ""], ["Брашно + мая (домашен хляб)", "1,72 €", ""], ["… още 23 продукта", "34,12 €", ""]],
    total: "Общо за седмицата", totalValue: "52,40 €", saved: "Спестено от промоции", savedValue: "−11,85 €",
    cook: "Сготви днес: пилешко филе",
    howTitle: "Как работи",
    steps: [
      ["Избери магазини", "Посочи до 3 магазина около теб — цените са точни за конкретния обект."],
      ["Задай бюджет и алергии", "Колко души сте, какво не ядете и колко искате да похарчите за колко дни."],
      ["Готви и пазарувай", "Получаваш меню по дни, рецепти и списък по магазини, който работи и офлайн."],
    ],
    whyTitle: "Защо да ни се довериш",
    why: [
      ["Безопасност при алергии", "Всяко меню се проверява автоматично за декларираните алергени — в продуктите и в текста на рецептите."],
      ["Прозрачна сметка", "Виждаш точно: брой пакети × цена = сума, и колко спестяваш от всяка промоция."],
      ["Качество, когато бюджетът позволява", "Избягваме имитиращи продукти и предпочитаме БДС и по-малко добавки, когато има място в бюджета."],
    ],
    pricingTitle: "Цени",
    free: "Първото меню (до 3 дни) е безплатно.",
    plans: [["Седмичен", "8 €", "/ седмица"], ["Месечен", "20 €", "/ месец"], ["Годишен", "200 €", "/ година"]],
    refund: "Пълно възстановяване при прекратяване до 48 часа след първата покупка.",
    refundLink: "Политика за прекратяване",
  },
  en: {
    title: "A weekly menu from the offers in your store",
    lead: "КоШиЯм collects current prices from Lidl, Kaufland, BILLA, T Market, Fantastico, CBA, METRO and more chains near you and builds a menu and shopping list for your budget, family and allergies.",
    cta: "Get it on Android",
    apkNote: `Test version ${APK_VERSION} (APK, ${APK_SIZE_MB} MB). When installing, allow "install unknown apps".`,
    secondary: "How it works",
    receipt: "Example bill · 2 adults + 1 child · 7 days",
    lines: [["Chicken breast · Lidl Varna", "2 × €5.29", "promo"], ["Onions 2 kg · Kaufland", "€1.49", ""], ["БДС white cheese 400 g", "€4.49", ""], ["Flour + yeast (home-made bread)", "€1.72", ""], ["… 23 more items", "€34.12", ""]],
    total: "Total for the week", totalValue: "€52.40", saved: "Saved with offers", savedValue: "−€11.85",
    cook: "Cook today: chicken breast",
    howTitle: "How it works",
    steps: [
      ["Pick your stores", "Choose up to 3 stores near you — prices are exact for that branch."],
      ["Set budget and allergies", "How many of you, what you don't eat, and how much to spend for how many days."],
      ["Cook and shop", "Get a day-by-day menu, recipes and a shopping list per store that works offline."],
    ],
    whyTitle: "Why you can trust it",
    why: [
      ["Allergy safety net", "Every menu is checked automatically for your declared allergens — in the products and in the recipe text."],
      ["Transparent maths", "See exactly: packs × price = cost, and how much each offer saves you."],
      ["Quality when the budget allows", "We avoid imitation products and prefer БДС and fewer additives when there is room in the budget."],
    ],
    pricingTitle: "Pricing",
    free: "Your first menu (up to 3 days) is free.",
    plans: [["Weekly", "€8", "/ week"], ["Monthly", "€20", "/ month"], ["Yearly", "€200", "/ year"]],
    refund: "Full refund if you cancel within 48 hours of your first purchase.",
    refundLink: "Refund policy",
  },
} as const;

export function Landing({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <h1>{c.title}</h1>
          <p className="lead">{c.lead}</p>
          {PLAY_URL ? <a className="btn" href={PLAY_URL}>{c.cta}</a> : <a className="btn" href={APK_URL} download>{c.cta}</a>}{" "}
          <a className="btn secondary" href="#how">{c.secondary}</a>
          {!PLAY_URL && <p className="note" style={{ marginTop: 10 }}>{c.apkNote}</p>}
        </div>
        <div className="card receipt" aria-label={c.receipt}>
          <div className="note">{c.receipt}</div>
          {c.lines.map(([name, price, tag]) => (
            <div className="row" key={name}>
              <span>{name} {tag === "promo" && <span className="badge promo">%</span>}</span>
              <span className="num">{price}</span>
            </div>
          ))}
          <div className="row total"><span>{c.total}</span><span className="num">{c.totalValue}</span></div>
          <div className="row"><span>{c.saved}</span><span className="num" style={{ color: "var(--brand)" }}>{c.savedValue}</span></div>
          <div style={{ marginTop: 10 }}><span className="badge cook">{c.cook}</span></div>
        </div>
      </section>

      <SavingsCalculator lang={lang} />

      <section className="block" id="how">
        <h2>{c.howTitle}</h2>
        <div className="grid3">
          {c.steps.map(([title, text], i) => (
            <div className="card" key={title}><div className="step">{i + 1}</div><h3>{title}</h3><p>{text}</p></div>
          ))}
        </div>
      </section>

      <section className="block">
        <h2>{c.whyTitle}</h2>
        <div className="grid3">
          {c.why.map(([title, text]) => <div className="card" key={title}><h3>{title}</h3><p>{text}</p></div>)}
        </div>
      </section>

      <section className="block" id="pricing">
        <h2>{c.pricingTitle}</h2>
        <p className="note">{c.free}</p>
        <div className="grid3">
          {c.plans.map(([name, price, per]) => (
            <div className="card" key={name}><h3>{name}</h3><div className="price num">{price} <small>{per}</small></div></div>
          ))}
        </div>
        <p className="note">{c.refund} <a href={legalHref(lang, "refund")}>{c.refundLink}</a></p>
      </section>
    </div>
  );
}
