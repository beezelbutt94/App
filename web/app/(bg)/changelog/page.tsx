import "../../editorial.css";
import {AppShell} from "../../../components/AppShell";
import {releases,verifiedReleaseNotes} from "../../../lib/editorial";
import {KIND_LABEL,loadChangelog} from "../../../lib/changelogFeed";
export const metadata={title:"Промени и подобрения | КоШиЯм",description:"Проверени нови функции, поправки и подобрения в КоШиЯм."};
export const revalidate=600;
const labels={"feature":"Нова функция","fix":"Поправка","improvement":"Подобрение","known-issue":"Известен проблем"};
const dayLabel=(day:string)=>new Intl.DateTimeFormat("bg-BG",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));
export default async function ChangelogPage(){
 const items=verifiedReleaseNotes(releases);
 const feed=await loadChangelog();
 const empty=!items.length&&!feed.deployed.length&&!feed.waiting.length;
 return <AppShell><section className="wrap editorial-page"><p className="note">КоШиЯм / Развитие</p>
 <h1>Промени и подобрения</h1>
 <p>Всяка промяна, влязла в основната версия, се появява тук автоматично с връзка към самата промяна. Като внедрени се показват само промените, които са в работещата в момента версия на сайта.</p>
 {feed.deployed.length>0&&<ol className="story" aria-label="Внедрени промени по дни">{feed.deployed.map(day=><li key={day.day} className="story-day">
  <h2>{dayLabel(day.day)}</h2>
  <ul>{day.posts.map(post=><li key={post.id} className="card story-post">
   <p className="note"><span className="pill" data-state="active">{KIND_LABEL[post.kind]}</span> · {post.area}</p>
   <h3>{post.title}</h3>
   <a href={post.evidenceUrl} rel="noopener noreferrer" target="_blank">Промяна №{post.number}</a>
  </li>)}</ul>
 </li>)}</ol>}
 {feed.waiting.length>0&&<section className="block"><h2>Очакват внедряване</h2>
  <p className="note">Тези промени са приети в кода, но още няма доказателство, че са в работещата версия.</p>
  <ul className="story-waiting">{feed.waiting.map(post=><li key={post.id} className="card story-post">
   <p className="note"><span className="pill" data-state="soon">{KIND_LABEL[post.kind]}</span> · {post.area} · {dayLabel(post.day)}</p>
   <h3>{post.title}</h3></li>)}</ul></section>}
 {items.length>0&&<ol className="editorial-releases">{items.map(r=><li className="card" key={r.id}><p className="note">{r.date} · {labels[r.kind]}</p><h2>{r.title}</h2><p>{r.description}</p><a href={r.deploymentUrl} rel="noopener noreferrer" target="_blank">Доказателство за внедряване</a></li>)}</ol>}
 {empty&&<div className="card" role="status"><h2>Няма потвърдени публични бележки</h2><p>Историята ще се попълва след проверка на реалните внедрявания.</p></div>}
 </section></AppShell>;
}
