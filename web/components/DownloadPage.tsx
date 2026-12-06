import { KoIcon } from "./KoIcon";
import { legalHref } from "./SiteShell";

const COPY = {
  bg: {
    eyebrow: "УЕБ ПРИЛОЖЕНИЕ",
    title: "Добави КоШиЯм на началния екран",
    lead: "Можеш да планираш менюто и покупките директно в браузъра. За по-бърз достъп добави икона на телефона или компютъра си.",
    web: "Отвори КоШиЯм",
    devices: [
      ["iPhone и iPad", "Отвори КоШиЯм в Safari. Избери „Споделяне“, после „Добавяне на началния екран“ и потвърди."],
      ["Телефон с Android", "Отвори КоШиЯм в Chrome. В менюто избери „Добавяне на началния екран“ или „Инсталиране на приложението“."],
      ["Компютър", "Потърси „Инсталиране“ в адресната лента или менюто на браузъра. Ако тази възможност липсва, запази сайта в отметките си."],
    ],
    offline: "Преди да тръгнеш за магазина",
    hint: "На лично устройство отвори готовото меню онлайн. Ако браузърът е запазил копие, можеш да видиш последното меню и да отбелязваш покупките без връзка. За ново меню, смяна на ястие или актуални цени ти трябва интернет.",
    privacy: "Поверителност",
    help: "Помощ",
  },
  en: {
    eyebrow: "WEB APP",
    title: "Add KoShiYam to your home screen",
    lead: "Plan meals and shopping in your browser. Add a shortcut on your phone or computer for quicker access. The dashboard is in Bulgarian.",
    web: "Open KoShiYam",
    devices: [
      ["iPhone and iPad", "Open KoShiYam in Safari. Choose Share, then Add to Home Screen and confirm."],
      ["Android phone", "Open KoShiYam in Chrome. From the menu, choose Add to Home screen or Install app."],
      ["Computer", "Look for Install in the address bar or browser menu. If it is unavailable, bookmark the site."],
    ],
    offline: "Before you go shopping",
    hint: "On a personal device, open your completed menu online. If your browser saved a copy, you can view your latest menu and tick off items offline. You need a connection to create a menu, swap meals or see current prices.",
    privacy: "Privacy",
    help: "Help",
  },
} as const;

export function DownloadPage({ lang }: { lang: "bg" | "en" }) {
  const t = COPY[lang];
  return <div className="ks-download">
    <section className="ks-blog-hero"><div className="ks-content-width">
      <span className="ks-eyebrow"><KoIcon name="mobile" size={18}/>{t.eyebrow}</span>
      <h1>{t.title}</h1>
      <p>{t.lead}</p>
      <div className="ks-download-actions">
        <a className="ks-download-button" href="/app">{t.web}<KoIcon name="arrow" size={18}/></a>
      </div>
    </div></section>
    <div className="ks-content-width ks-download-body">
      <div className="ks-download-side">
        {t.devices.map(([device, help]) => <section className="ks-download-card" key={device}>
          <h2>{device}</h2><p>{help}</p>
        </section>)}
      </div>
      <div className="ks-download-side">
        <section className="ks-download-card">
          <h2>{t.offline}</h2>
          <p>{t.hint}</p>
        </section>
        <p className="ks-download-legal">
          <a href={lang === "en" ? "/en/help" : "/help"}>{t.help}</a> · <a href={legalHref(lang, "privacy")}>{t.privacy}</a>
        </p>
      </div>
    </div>
  </div>;
}
