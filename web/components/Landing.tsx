import type { Lang } from "@/lib/legal";
import { SavingsCalculator } from "./SavingsCalculator";
import { legalHref } from "./SiteShell";

import { GettingStarted } from "./GettingStarted";

const COPY = {
  bg: {
    title: "Седмично меню от промоциите в твоя магазин",
    lead: "КоШиЯм събира актуалните цени на Lidl, Kaufland, BILLA, T Market, Fantastico, CBA, METRO и други вериги близо до теб и съставя меню и списък за пазаруване за твоя бюджет, семейство и алергии.",
    cta: "Изтегли за Android",
    web: "Отвори уеб приложението",
    login: "Вход в профила",
    webNote: "Уеб версията позволява вход, преглед на менюта и списъци за покупки. Създаването на нови менюта засега е в Android приложението.",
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
    web: "Open web app",
    login: "Log in",
    webNote: "The web version lets you sign in and view saved menus and shopping lists. New menu generation is currently available in the Android app.",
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

const VISUAL = {
  bg: {
    kicker: "Планирай · Пазарувай · Готви",
    title: "Ко ши ям тази седмица?",
    lead: "Меню и списък за покупки според хората у дома, бюджета и избраните магазини. По-малко чудене всеки ден.",
    open: "Виж моите менюта",
    how: "Как работи",
    signIn: "Вход в профила",
    android: "Изтегли за Android",
    limitation: "В браузъра можеш да разглеждаш записаните менюта и покупки. Ново меню засега се създава в Android приложението.",
    example: "Примерен екран",
    demonstration: "ДЕМО",
    week: "Една седмица, един ясен план",
    days: [["Понеделник", "Пилешко със зеленчуци"], ["Вторник", "Леща със салата"], ["Сряда", "Печена риба с картофи"]],
    basket: "Покупки по магазини",
    basketDetail: "Продукти, разфасовки и обща сметка",
    exampleNote: "Илюстрация на интерфейса, а не генериран план. Ястията и цените не са проверени за твоя профил.",
    promises: [
      ["Меню без ежедневно чудене", "Отваряш деня и виждаш планираните хранения и рецепти."],
      ["Покупки със смисъл", "Преглеждаш нужните количества, разфасовки и наличностите вкъщи."],
      ["Ясен бюджет", "Виждаш изчислената кошница и кои цени са ориентировъчни."],
    ],
  },
  en: {
    kicker: "Plan · Shop · Cook",
    title: "What are we eating this week?",
    lead: "A menu and shopping list for your household, budget and selected stores. Spend less time deciding what to cook.",
    open: "View my menus",
    how: "How it works",
    signIn: "Sign in",
    android: "Get it for Android",
    limitation: "The browser lets you view saved menus and grocery lists. New menus are currently created in the Android app.",
    example: "Example screen",
    demonstration: "DEMO",
    week: "One week, one clear plan",
    days: [["Monday", "Chicken and vegetables"], ["Tuesday", "Lentils and salad"], ["Wednesday", "Baked fish and potatoes"]],
    basket: "Shopping by store",
    basketDetail: "Products, pack sizes and basket total",
    exampleNote: "Illustrative interface, not a generated plan. Meals and prices have not been validated for your profile.",
    promises: [
      ["Know what to cook", "Open today and see your planned meals and recipes."],
      ["Buy what you need", "Review quantities, pack sizes and what you already have."],
      ["See the real constraints", "Check your calculated basket and which prices are estimates."],
    ],
  },
} as const;

export function Landing({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const v = VISUAL[lang];
  return (
    <div className="wrap ky-landing">
      <section className="ky-hero" aria-labelledby="ky-hero-title">
        <div className="ky-hero-copy">
          <p className="ky-kicker">{v.kicker}</p>
          <h1 id="ky-hero-title">{v.title}</h1>
          <p className="ky-lead">{v.lead}</p>
          <div className="ky-actions">
            <a className="btn" href="/app">{v.open}</a>
            <a className="btn secondary" href="#how">{v.how}</a>
          </div>
          <p className="ky-platform-note">{v.limitation}</p>
          <div className="ky-quick-links">
            <a href="/app/login">{v.signIn}</a>
            <span aria-hidden="true"> · </span>
            <a href="#download">{v.android}</a>
          </div>
        </div>
        <div className="ky-demo-panel" aria-label={v.example}>
          <div className="ky-demo-head">
            <span>{v.example}</span>
            <span className="ky-demo-tag">{v.demonstration}</span>
          </div>
          <h2>{v.week}</h2>
          <ol className="ky-meal-preview">
            {v.days.map(([day, meal]) => (
              <li key={day}>
                <span className="ky-meal-day">{day}</span>
                <strong>{meal}</strong>
              </li>
            ))}
          </ol>
          <div className="ky-basket-preview">
            <span className="ky-basket-symbol" aria-hidden="true">✓</span>
            <div><strong>{v.basket}</strong><p>{v.basketDetail}</p></div>
          </div>
          <p className="ky-demo-note">{v.exampleNote}</p>
        </div>
      </section>

      <section className="ky-benefits" aria-label={lang === "bg" ? "Полезни функции" : "Everyday benefits"}>
        {v.promises.map(([title, detail], i) => (
          <article key={title}>
            <span className="ky-benefit-number">0{i + 1}</span>
            <h2>{title}</h2>
            <p>{detail}</p>
          </article>
        ))}
      </section>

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

      <SavingsCalculator lang={lang} />

      <section className="block" id="pricing">
        <h2>{c.pricingTitle}</h2>
        <p className="note">{c.free}</p>
        <div className="grid3">
          {c.plans.map(([name, price, per]) => (
            <div className="card plan" key={name}><h3>{name}</h3><div className="price num">{price} <small>{per}</small></div><p className="note">{lang === "en" ? "Renews automatically until cancelled. Subscribe in the app." : "Подновява се автоматично до прекратяване. Абонирай се в приложението."}</p><a className="btn secondary" href="#download">{lang === "en" ? "Start in the app" : "Започни в приложението"}</a></div>
          ))}
        </div>
        <p className="note">{c.refund} <a href={legalHref(lang, "refund")}>{c.refundLink}</a></p>
      </section>
      <GettingStarted lang={lang} />
    </div>
  );
}
