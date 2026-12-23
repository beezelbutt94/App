import type { Lang } from "@/lib/legal";
import { APK_URL, APK_VERSION, PLAY_URL } from "@/lib/download";
import { legalHref } from "./SiteShell";

const COPY = {
  en: {
    title: "Start with your free menu", intro: "Create your menu in the browser at /app or in the Android app. Both use the same account.",
    web: "Open web app", signIn: "Log in to your account",
    download: "Download for Android", version: `Test version ${APK_VERSION}`,
    steps: [
      ["Download and install", "Open this page on your Android phone and download the APK. Open the downloaded file and, if asked, allow your browser to install this app. You can turn that permission off again afterwards. Only install files from a source you trust."],
      ["Make it yours", "Create an account and set who is eating, for how many days, your diet, allergies and favourite foods."],
      ["Plan, shop and cook", "Generate your free menu. Open a recipe or tick off your shopping list. Saved menus and shopping lists remain available offline; generating menus and swapping meals need a connection."],
    ],
    faq: "Questions before you start",
    questions: [
      ["Is there an iPhone or browser app?", "In the browser, yes: sign in at /app on a phone or computer to create menus, swap dishes and see your shopping list. There is no separate iPhone app; the app is for Android."],
      ["Do I need to pay to try it?", "All menus and meal swaps are free. No subscription or card is required."],
      ["Can I cancel?", "Manage your subscription from the Premium screen in the app. Cancelling within 48 hours of the first purchase qualifies for a full refund; later cancellations keep access until the end of the paid period. See the refund policy for details."],
      ["Are allergy checks guaranteed?", "No. Always check product labels, including traces and cross-contamination warnings; the planner cannot guarantee an allergen-free meal."],
      ["What if something goes wrong?", "Check your internet connection and try again. In the app, use Report an issue to send a recipe, billing or app problem. You can delete your account from Profile."],
    ],
    policy: "Read the refund policy", safety: "Health and allergy disclaimer",
  },
  bg: {
    title: "Започни с безплатно меню", intro: "Създай менюто си в браузъра от /app или в приложението за Android. И двете работят с един и същ профил.",
    web: "Отвори уеб приложението", signIn: "Вход в профила",
    download: "Изтегли за Android", version: `Тестова версия ${APK_VERSION}`,
    steps: [
      ["Изтегли и инсталирай", "Отвори тази страница на телефона си с Android и изтегли APK файла. Отвори изтегления файл и при нужда разреши на браузъра да инсталира приложението. След това можеш отново да изключиш това разрешение. Инсталирай файлове само от източник, на който имаш доверие."],
      ["Настрой за своето домакинство", "Създай акаунт и задай кой ще яде, за колко дни, режима на хранене, алергиите и любимите ви храни."],
      ["Планирай, пазарувай и готви", "Генерирай безплатното меню. Отвори рецепта или отметни покупките. Запазените менюта и списъци са достъпни офлайн; генерирането на меню и смяната на ястия изискват връзка."],
    ],
    faq: "Често задавани въпроси",
    questions: [
      ["Има ли версия за iPhone или браузър?", "За браузър — да: влез в /app от телефон или компютър, за да създаваш менюта, да сменяш ястия и да виждаш списъка за пазаруване. Отделно приложение за iPhone няма; приложението е за Android."],
      ["Трябва ли да платя, за да опитам?", "Всички менюта и смени на ястия са безплатни. Не се изисква абонамент или карта."],
      ["Мога ли да прекратя абонамента?", "Управлявай абонамента от екрана Premium в приложението. При прекратяване до 48 часа след първата покупка получаваш пълно възстановяване; след това достъпът остава до края на платения период. Виж политиката за подробности."],
      ["Гарантирани ли са проверките за алергии?", "Не. Винаги проверявай етикетите, включително за следи и кръстосано замърсяване; приложението не може да гарантира ястие без алергени."],
      ["Какво да направя при проблем?", "Провери интернет връзката и опитай отново. Използвай „Докладвай проблем“ в приложението за рецепти, плащания или грешки. Можеш да изтриеш акаунта си от Профил."],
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
        <a className="btn secondary" href="/app">{c.web}</a>{" "}
        <a className="btn secondary" href={lang === "en" ? "/en/app/login" : "/app/login"}>{c.signIn}</a>
      </div>
      <a className="btn" href={PLAY_URL || APK_URL} download={PLAY_URL ? undefined : true}>{c.download}</a>
      {!PLAY_URL && <p className="note">{c.version} · APK</p>}
      <ol className="install-steps card">
        {c.steps.map(([title, body], i) => <li key={title}>
          <h3>{title}</h3><p>{i === 0 && PLAY_URL ? (lang === "en" ? "Open the Google Play listing on your Android phone and select Install." : "Отвори страницата в Google Play на телефона си с Android и избери „Инсталиране“.") : body}</p>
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
