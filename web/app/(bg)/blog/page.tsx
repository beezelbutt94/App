import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { classifyAnnouncement, sortAnnouncements, type PublicAnnouncement } from "@/lib/publicUpdates";

export const dynamic = "force-dynamic";
export const metadata = { title: "Новини, промени и поддръжка | КоШиЯм", description:"Проверени промени в КоШиЯм и предварително обявени периоди на поддръжка." };
const d = (value: string) => new Intl.DateTimeFormat("bg-BG", { dateStyle:"long", timeStyle:"short", timeZone:"Europe/Sofia" }).format(new Date(value));

export default async function BlogPage() {
  // Anonymous public READ only. The signed-in administration and automated publisher
  // deliberately do not get any write capability from this page.
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {auth:{persistSession:false,autoRefreshToken:false}});
  const { data, error } = await client.from("product_announcements")
    .select("id,kind,title,body,source_url,published_at,maintenance_starts_at,maintenance_ends_at")
    .lte("published_at",new Date().toISOString()).order("published_at",{ascending:false}).limit(100);
  const entries = sortAnnouncements((data??[]) as PublicAnnouncement[]);
  const changes = entries.filter(x=>classifyAnnouncement(x)==="changes");
  const maintenance = entries.filter(x=>classifyAnnouncement(x)==="maintenance");
  return <SiteShell lang="bg"><div className="wrap" style={{paddingTop:36,paddingBottom:64}}>
    <p><Link href="/">← Начало</Link></p>
    <h1>Блог и новини</h1>
    <p className="note">История на потвърдените промени и обявена поддръжка. Информацията се показва само след публикуване на проверено съобщение.</p>
    <nav className="bar" aria-label="Раздели на блога" style={{display:"flex",gap:16,flexWrap:"wrap"}}>
      <a href="#updates">Промени в приложението</a><a href="#maintenance">Планирана поддръжка</a>
    </nav>
    {error && <p className="alert" role="alert">Новините временно не могат да бъдат заредени. Не правим предположения за поддръжка или статус.</p>}
    <section className="block" id="updates" aria-labelledby="updates-title">
      <h2 id="updates-title">Хронология на промените</h2>
      {changes.length===0 ? <p className="note">Няма публикувани потвърдени промени.</p> :
        <ol>{changes.map(row=><li key={row.id} className="card">
          <h3>{row.title}</h3><p><time dateTime={row.published_at}>{d(row.published_at)}</time> · {row.kind==="release"?"Нова версия":"Подобрение"}</p>
          <p style={{whiteSpace:"pre-wrap"}}>{row.body}</p><p><a href={row.source_url} rel="noopener noreferrer" target="_blank">Източник и подробности</a></p>
        </li>)}</ol>}
    </section>
    <section className="block" id="maintenance" aria-labelledby="maintenance-title">
      <h2 id="maintenance-title">Планирана поддръжка</h2>
      {maintenance.length===0 ? <p className="note">Няма публикувани съобщения за поддръжка. Това не е гаранция за непрекъсната работа.</p> :
        <ol>{maintenance.map(row=><li key={row.id} className="card">
          <h3>{row.title}</h3><p>Обявено: <time dateTime={row.published_at}>{d(row.published_at)}</time></p>
          {row.maintenance_starts_at && row.maintenance_ends_at && <p>
            <strong>Период:</strong> <time dateTime={row.maintenance_starts_at}>{d(row.maintenance_starts_at)}</time> – <time dateTime={row.maintenance_ends_at}>{d(row.maintenance_ends_at)}</time>
          </p>}
          <p style={{whiteSpace:"pre-wrap"}}>{row.body}</p><p><a href={row.source_url} target="_blank" rel="noopener noreferrer">Официално обявление</a></p>
        </li>)}</ol>}
    </section>
  </div></SiteShell>;
}
