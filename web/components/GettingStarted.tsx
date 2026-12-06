import type { Lang } from "@/lib/legal";
import { legalHref } from "./SiteShell";

const COPY = {
  bg: {
    title: "Създай първото си меню",
    intro: "Влез в браузъра, избери магазините си и задай бюджет за домакинството.",
    web: "Отвори КоШиЯм",
    install: "Добави на началния екран",
    faq: "Често задавани въпроси",
    questions: [
      ["Работи ли на телефона?", "Да. Отвори сайта в браузъра или го добави на началния екран."],
      ["Трябва ли да платя, за да опитам?", "Първото меню за до 3 дни е безплатно. Виж цените в раздел „Планове“."],
      ["Къде мога да прекратя абонамента?", "Отвори „Профил“ → „Абонамент“ и провери условията преди потвърждение."],
      ["Мога ли да пазарувам без интернет?", "Отвори готовото меню онлайн на лично устройство. Ако браузърът запази копие, можеш да прегледаш последното меню и да отмяташ покупки без връзка. За ново меню и смяна на ястие е нужен интернет."],
      ["Гарантирани ли са цените и проверките за алергии?", "Цените може да са приблизителни. Провери цените в магазина и етикета на всяка опаковка, включително предупрежденията за следи от алергени. Приложението не може да гарантира липса на алергени."],
    ],
    policy: "Политика за възстановяване",
    safety: "Здраве и алергии",
  },
  en: {
    title: "Create your first menu",
    intro: "Sign in using your browser, choose your stores and set a household budget.",
    web: "Open KoShiYam",
    install: "Add to your home screen",
    faq: "Frequently asked questions",
    questions: [
      ["Can I use KoShiYam on my phone?", "Yes. Open it in a browser or add it to your home screen. The dashboard is in Bulgarian."],
      ["Do I need to pay to try it?", "Your first menu of up to 3 days is free. See Plans for prices."],
      ["Where can I cancel my subscription?", "Open Account → Subscription and review the terms before confirming."],
      ["Can I shop offline?", "Open your completed menu online on a personal device. If the browser saves a copy, you can view the latest menu and tick off items offline. You need a connection to generate menus and swap meals."],
      ["Are prices and allergy checks guaranteed?", "Prices may be estimates. Check the store price and the label on each pack, including any warnings about traces. The app cannot guarantee an allergen-free meal."],
    ],
    policy: "Read the refund policy",
    safety: "Health and allergy disclaimer",
  },
} as const;

export function GettingStarted({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return <>
    <section className="block" id="download" aria-labelledby="download-title">
      <h2 id="download-title">{c.title}</h2>
      <p>{c.intro}</p>
      <div className="platform-actions">
        <a className="btn" href={lang === "en" ? "/en/app/login" : "/app"}>{c.web}</a>
        <a className="btn secondary" href={lang === "en" ? "/en/download" : "/download"}>{c.install}</a>
      </div>
    </section>
    <section className="block" id="faq" aria-labelledby="faq-title">
      <h2 id="faq-title">{c.faq}</h2>
      <div className="faq-list">{c.questions.map(([question, answer]) => <details className="card" key={question}>
        <summary>{question}</summary><p>{answer}</p>
      </details>)}</div>
      <p className="note"><a href={legalHref(lang, "refund")}>{c.policy}</a> · <a href={legalHref(lang, "disclaimer")}>{c.safety}</a></p>
    </section>
  </>;
}
