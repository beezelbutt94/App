import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { getPublicUpdates, type PublicUpdate } from "@/lib/publicUpdates";

export const metadata = {
  title: "Новини, версии и поддръжка | КоШиЯм",
  description: "Публична хронология на версиите на КоШиЯм и официално обявени прозорци за поддръжка.",
};
type Section = "changes" | "maintenance" | "guides";
const sections: { key: Section; title: string }[] = [
  { key: "changes", title: "Промени и версии" },
  { key: "maintenance", title: "Поддръжка" },
  { key: "guides", title: "Съвети и ръководства" },
];
const dateInBg = (value: string) =>
  new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
function UpdateCard({ update }: { update: PublicUpdate }) {
  return <article className="card" style={{ marginBottom: 16, padding: 24 }}>
    <p className="note">{update.type === "release" ? "Публикувана версия" : update.status === "completed" ? "Приключила поддръжка" : "Обявена поддръжка"} · {dateInBg(update.publishedAt)}</p>
    <h2>{update.title}</h2>
    <p>{update.description}</p>
    {update.startsAt && update.endsAt && <p><strong>Период:</strong> {dateInBg(update.startsAt)} – {dateInBg(update.endsAt)} (София)</p>}
    <p><a href={update.url} target="_blank" rel="noopener noreferrer">Първоизточник в GitHub</a></p>
  </article>;
}
export default async function BlogPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const params = await searchParams;
  const section: Section = params.section === "maintenance" || params.section === "guides" ? params.section : "changes";
  const updates = await getPublicUpdates();
  const filtered = updates.filter(item => section === "maintenance" ? item.type === "maintenance" : item.type === "release");
  return <SiteShell lang="bg"><div className="wrap" style={{ paddingTop: 40, paddingBottom: 80, maxWidth: 920 }}>
    <p className="note">КОШИЯМ · НОВИНИ</p>
    <h1>Какво е новото</h1>
    <p>Прозрачно за всички — публикувани версии, предстоящи паузи и полезни материали.</p>
    <nav aria-label="Раздели в блога" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 28, marginBottom: 28 }}>
      {sections.map(s => <Link key={s.key} className={section === s.key ? "btn" : "btn secondary"}
        aria-current={section === s.key ? "page" : undefined} href={s.key === "changes" ? "/blog" : "/blog?section=" + s.key}>{s.title}</Link>)}
    </nav>
    {section === "guides" ? <section className="block">
      <h2>Практични ръководства</h2>
      <p>Отбележете продуктите, които вече имате вкъщи, преди да генерирате меню.</p>
      <p>При смяна на ястие проверявайте алергените и количествата. Допълнителните порции трябва да бъдат включени в покупките и бюджета.</p>
      <p>Публичната секция за лични рецепти ще се добави след завършване на защитения импорт и прегледа на рецепти.</p>
    </section> : <>
      <p className="note">{section === "maintenance"
        ? "Показват се само обявления с етикет maintenance-announcement, валидни начало и край."
        : "Тук автоматично се появяват публикуваните стабилни версии от официалното GitHub хранилище."}</p>
      {filtered.length ? filtered.map((item, idx) => <UpdateCard key={item.url + idx} update={item}/>)
        : <div className="card" role="status" style={{ padding: 24 }}>
            <h2>Няма потвърдени съобщения</h2>
            <p>В момента няма налични официални записи в този раздел. Ако източникът е временно недостъпен, тук няма да се показва предполагаема информация.</p>
          </div>}
    </>}
  </div></SiteShell>;
}
