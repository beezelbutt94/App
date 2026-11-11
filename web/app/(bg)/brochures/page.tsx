import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";
import { todayInSofia } from "@/lib/todayOverview";
import { refreshPlan, shortDay, type Brochure, type BrochureState } from "@/lib/brochureSchedule";

export const dynamic = "force-dynamic";
export const metadata = { title: "Брошури", description: "Актуалните брошури на магазините и кога се сменят." };

const stateLabel: Record<BrochureState, string> = {
  upcoming: "Предстои", active: "Валидна сега", ending: "Изтича скоро", expired: "Изтекла",
};
const pillState: Record<BrochureState, string> = { upcoming: "", active: "active", ending: "soon", expired: "" };

export default async function BrochuresPage() {
  const db = await sessionClient();
  const today = todayInSofia();
  // Row level security limits this to published brochures that have started and not yet ended.
  const { data, error } = await db.from("media_library")
    .select("id,title,description,source_label,source_url,valid_from,valid_to")
    .eq("status", "published").eq("kind", "brochure").order("valid_from", { ascending: true }).limit(120);
  const plan = refreshPlan((data ?? []) as Brochure[], today);

  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p className="ks-eyebrow">ПРОМОЦИИ ПО МАГАЗИНИ</p>
    <h1>Брошури</h1>
    <p>Актуалните брошури на магазините, подредени по това коя се сменя най-скоро. Цените в менютата се обновяват всеки ден; когато една брошура изтече, очакваме новата на следващия ден.</p>
    {error && <p className="alert" role="alert">Брошурите временно не могат да се заредят.</p>}
    {!error && plan.length === 0 && <div className="card" role="status"><h2>Все още няма публикувани брошури</h2>
      <p>Тук се показват само одобрени брошури с посочен източник и срок на валидност.</p></div>}
    <div className="brochure-grid">{plan.map((shop) => <article className="card brochure-card" key={shop.shop}>
      <h2>{shop.shop}</h2>
      <p className="brochure-next">{shop.due ? "Няма валидна брошура — проверяваме за нова всеки ден."
        : shop.nextCheck === today ? "Следваща проверка: днес" : `Следваща смяна: ${shortDay(shop.nextCheck)}`}</p>
      <ul>{shop.brochures.map((b) => <li key={b.id}>
        <span><span className="pill" data-state={pillState[b.state]}>{stateLabel[b.state]}</span></span>
        <strong>{b.title}</strong>
        {b.description && <span className="note">{b.description}</span>}
        <span className="note">{b.valid_from ? `от ${shortDay(b.valid_from)}` : "без начална дата"}{b.valid_to ? ` до ${shortDay(b.valid_to)}` : " · без крайна дата"}</span>
        <a href={b.source_url} rel="noopener noreferrer" target="_blank">Отвори при {b.source_label}</a>
      </li>)}</ul>
    </article>)}</div>
    <p className="note">Провери цените и сроковете при самия търговец преди покупка. Брошурата показва оферти, не наличност в конкретен магазин.</p>
  </div></SiteShell>;
}
