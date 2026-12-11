import type { Lang } from "@/lib/legal";
import { legalHref } from "./SiteShell";

const COPY = {
  en: {
    title: "Start with your free menu", intro: "Open KoShiYam in your browser to plan meals and check your shopping list.",
    web: "Open web app", signIn: "Log in to your account",
    steps: [
      ["Open the web app", "Visit koshiyam.app on your phone or computer."],
      ["Make it yours", "Create an account, choose your stores and set your household size, budget, diet and allergies."],
      ["Plan, shop and cook", "Generate your free menu. Open a recipe or tick off your shopping list. Saved menus and shopping lists remain available offline; generating menus and swapping meals need a connection."],
    ],
    faq: "Questions before you start",
    questions: [
      ["Is there an iPhone or browser app?", "Yes. Open koshiyam.app in your browser."],
      ["Do I need to pay to try it?", "Your first menu of up to 3 days is free."],
      ["Can I cancel?", "Manage your subscription from the Premium screen in the app. Cancelling within 48 hours of the first purchase qualifies for a full refund; later cancellations keep access until the end of the paid period. See the refund policy for details."],
      ["Are prices and allergy checks guaranteed?", "Prices can change and some estimates use recent historical prices. Check the store price before buying. Always check product labels, including traces and cross-contamination warnings; the planner cannot guarantee an allergen-free meal."],
      ["What if something goes wrong?", "Check your internet connection and try again. In the app, use Report an issue to send a recipe, store-data, billing or app problem. You can delete your account from Profile."],
    ],
    policy: "Read the refund policy", safety: "Health and allergy disclaimer",
  },
  bg: {
    title: "Започни с безплатно меню", intro: "Отвори КоШиЯм в браузъра, за да планираш менюто и да прегледаш покупките.",
    web: "Отвори уеб приложението", signIn: "Вход в профила",
    steps: [
      ["Отвори приложението", "Посети koshiyam.app от телефона или компютъра си."],
      ["Настрой за своето домакинство", "Създай акаунт, избери магазини и задай брой хора, бюджет, режим на хранене и алергии."],
      ["Планирай, пазарувай и готви", "Генерирай безплатното меню. Отвори рецепта или отметни покупките. Запазените менюта и списъци са достъпни офлайн; генерирането на меню и смяната на ястия изискват връзка."],
    ],
    faq: "Често задавани въпроси",
    questions: [
      ["Има ли версия за iPhone или браузър?", "Да. Отвори koshiyam.app в браузъра си."],
      ["Трябва ли да платя, за да опитам?", "Първото меню за до 3 дни е безплатно."],
      ["Мога ли да прекратя абонамента?", "Управлявай абонамента от екрана Premium в приложението. При прекратяване до 48 часа след първата покупка получаваш пълно възстановяване; след това достъпът остава до края на платения период. Виж политиката за подробности."],
      ["Гарантирани ли са цените и проверките за алергии?", "Цените се променят, а някои оценки използват скорошни исторически цени. Провери цената в магазина преди покупка. Винаги проверявай етикетите, включително за следи и кръстосано замърсяване; приложението не може да гарантира ястие без алергени."],
      ["Какво да направя при проблем?", "Провери интернет връзката и опитай отново. Използвай „Докладвай проблем“ в приложението за рецепти, данни за магазини, плащания или грешки. Можеш да изтриеш акаунта си от Профил."],
    ],
    policy: "Политика за възстановяване", safety: "Здраве и алергии",
  },
} as const;

export function GettingStarted({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  return <>
    <section className="block" id="download" aria-labelledby="download-title">
      <h2 id="download-title">{c.title}</h2>
      <p>{c.intro}</p>
      <div className="platform-actions">
        <a className="btn" href="/app">{c.web}</a>{" "}
        <a className="btn secondary" href={lang === "en" ? "/en/app/login" : "/app/login"}>{c.signIn}</a>
      </div>
      <ol className="install-steps card">
        {c.steps.map(([title, body]) => <li key={title}>
          <h3>{title}</h3><p>{body}</p>
        </li>)}
      </ol>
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
