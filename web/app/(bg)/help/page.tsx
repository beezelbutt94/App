import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { KoIcon } from "@/components/KoIcon";

export const metadata = { title: "Помощ | КоШиЯм", description: "Отговори за менюта, покупки, алергени, вход и синхронизация." };

const questions = [
  { q: "Как да създам първото си седмично меню?", a: "Влез в профила си и настрой домакинството, бюджета, предпочитаните продукти и алергените. Генерирането на ново меню засега е достъпно в Android приложението." },
  { q: "Как се синхронизират Web и Android?", a: "Влез със същия акаунт и на двете устройства. Уеб приложението показва менюта и покупки, достъпни чрез твоя профил и проверени права за домакинство. При офлайн работа Android синхронизира след възстановяване на връзката." },
  { q: "Мога ли да разчитам на всяка показана цена?", a: "Не. Цените зависят от магазина, валидността и източника. Статистическите оценки не са гарантирани каталожни цени. Провери актуалната оферта преди покупка." },
  { q: "Как се проверяват алергените?", a: "Непроверен етикет или неизвестна съставка не са доказателство за безопасност. Проверявай оригиналния етикет и се консултирай със специалист при тежка алергия." },
  { q: "Не мога да вляза или съм забравил парола.", a: "Използвай входа и възстановяването на паролата. Ако не пристигне писмо, провери Spam и адреса; не изпращай паролата си по имейл." },
  { q: "Какво влиза в личната книга с рецепти?", a: "Записаните рецепти са лични чернови. Те не се добавят автоматично към планирането без проверка на количества, алергени и хранителна информация." },
];

export default function HelpPage() {
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p className="ks-eyebrow"><KoIcon name="lightbulb" size={18}/> ПОДДРЪЖКА</p>
    <h1>Помощ за КоШиЯм</h1>
    <p>Кратки отговори за седмичните менюта, пазаруването, профила и безопасността на данните.</p>
    <section className="ks-guide-grid" aria-label="Често задавани въпроси">
      {questions.map(item => <article className="ks-guide-card" key={item.q}>
        <h2>{item.q}</h2><p>{item.a}</p>
      </article>)}
    </section>
    <section className="block" aria-label="Полезни връзки">
      <h2>Полезни връзки</h2>
      <p><Link href="/app/login">Вход и възстановяване на парола</Link> · <Link href="/guides">Идеи и ръководства</Link> · <Link href="/app">Моето табло</Link></p>
      <p>При въпроси за поверителността виж <Link href="/privacy">Политика за поверителност</Link>.</p>
    </section>
  </div></SiteShell>;
}
import type {Metadata} from "next";
import {SiteShell} from "@/components/SiteShell";
import {HelpPage} from "@/components/HelpPage";
export const metadata:Metadata={title:"Помощ",description:"Отговори за профила, менюто, покупките, абонамента и приложението за Android.",alternates:{canonical:"/help",languages:{bg:"/help",en:"/en/help"}}};
export default function Help(){return <SiteShell lang="bg" alternate="/en/help"><HelpPage lang="bg"/></SiteShell>;}
