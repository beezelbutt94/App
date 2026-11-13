import "../../editorial.css";
import {AppShell} from "../../../components/AppShell";
import {releases,verifiedReleaseNotes} from "../../../lib/editorial";
export const metadata={title:"Промени и поправки | КоШиЯм",description:"Проверени нови функции, поправки и подобрения в КоШиЯм."};
const labels={"feature":"Нова функция","fix":"Поправка","improvement":"Подобрение","known-issue":"Известен проблем"};
export default function ChangelogPage(){
 const items=verifiedReleaseNotes(releases);
 return <AppShell><section className="wrap editorial-page"><p className="note">КоШиЯм / Развитие</p>
 <h1>Промени и поправки</h1>
 <p>Тук се публикуват само промени с потвърдено внедряване. Планирани промени не се представят като готови.</p>
 {items.length?<ol className="editorial-releases">{items.map(r=><li className="card" key={r.id}><p className="note">{r.date} · {labels[r.kind]}</p><h2>{r.title}</h2><p>{r.description}</p><a href={r.deploymentUrl} rel="noopener noreferrer" target="_blank">Доказателство за внедряване</a></li>)}</ol>:
 <div className="card" role="status"><h2>Няма потвърдени публични бележки</h2><p>Историята ще се попълва след проверка на реалните внедрявания.</p></div>}
 </section></AppShell>;
}
