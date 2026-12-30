import "../../editorial.css";
import type {Metadata} from "next";
import Link from "next/link";
import {AppShell} from "../../../components/AppShell";
import {formatBlogDate,postHref} from "../../../lib/blog";
import {releaseDays,releases,type ReleaseNote} from "../../../lib/editorial";
import {readPublished,storyline} from "../../../lib/editorialFeed";

export const revalidate=600;
export const metadata:Metadata={title:"Промени и подобрения | КоШиЯм",description:"Потвърдените внедрявания в КоШиЯм и статиите от блога, които разказват за промените."};
const kinds:Record<ReleaseNote["kind"],string>={feature:"Нова функция",fix:"Поправка",improvement:"Подобрение","known-issue":"Известен проблем"};
const channels:Record<ReleaseNote["channel"],string>={web:"Сайт",api:"Услуга",android:"Приложение за Android"};
/** The commit is shown short; an Android version name is shown whole. */
const shortVersion=(r:ReleaseNote)=>r.channel==="android"?r.version:r.version.slice(0,7);
export default async function ChangelogPage(){
 const days=releaseDays(releases);
 const feed=await readPublished("bg","maintenance");
 const chapters=storyline(feed.posts);
 return <AppShell><section className="wrap editorial-page"><p className="note">КоШиЯм / Развитие</p>
 <h1>Промени и подобрения</h1>
 <p>Тук се публикуват само промени с потвърдено внедряване. Планирани промени не се представят като готови.</p>
 <section className="editorial-part" aria-labelledby="releases"><h2 id="releases">Потвърдени внедрявания</h2>
 {days.length?days.map(d=><section key={d.key} className="editorial-chapter" aria-labelledby={"d"+d.key}><h3 id={"d"+d.key}>{d.label}</h3>
 <ol className="editorial-releases">{d.notes.map(r=><li className="card" key={r.id}><p className="note">{channels[r.channel]} · {kinds[r.kind]} · версия {shortVersion(r)}</p><h4>{r.title}</h4>{r.description&&<p>{r.description}</p>}<a href={r.evidenceUrl} rel="noopener noreferrer" target="_blank">Доказателство за внедряване</a></li>)}</ol></section>):
 <div className="card" role="status"><h3>Няма потвърдени публични бележки</h3><p>Историята ще се попълва след проверка на реалните внедрявания.</p></div>}
 </section>
 <section className="editorial-part" aria-labelledby="articles"><h2 id="articles">Статии за промените</h2>
 <p>Това са статии от блога. Датата е денят, в който статията е публикувана, и не потвърждава внедряване.</p>
 {feed.state==="unavailable"?<div className="card" role="status"><h3>Статиите са временно недостъпни</h3><p>В момента не можем да проверим кои статии са публикувани. Опитай отново след малко.</p></div>:
 chapters.length?chapters.map(c=><section key={c.key} className="editorial-chapter" aria-labelledby={"m"+c.key}><h3 id={"m"+c.key}>{c.label}</h3>
 <ol className="editorial-story">{c.posts.map(n=><li key={n.slug}><p className="note">Статия от <time dateTime={n.publishedAt}>{formatBlogDate(n.publishedAt,"bg")}</time></p><h4><Link href={postHref(n)}>{n.title}</Link></h4><p>{n.summary}</p></li>)}</ol></section>):
 <div className="card" role="status"><h3>Все още няма публикувани статии</h3><p>Статиите за промените се появяват тук, след като бъдат публикувани в блога.</p></div>}
 </section>
 </section></AppShell>;
}
