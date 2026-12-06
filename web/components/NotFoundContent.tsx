import Link from "next/link";
import {KoIcon} from "./KoIcon";

const COPY={
 bg:{code:"404",title:"Тази страница я няма в менюто.",lead:"Може адресът да е сгрешен или страницата да е преместена. Ето откъде да продължиш:",
  links:[["/","Начало","home"],["/blog","Блог","news"],["/blog?section=food","Познай храната","leaf"],["/download","Добави на началния екран","mobile"],["/app","Моето табло","calendar"],["/help","Помощ","lightbulb"]]},
 en:{code:"404",title:"This page is not on the menu.",lead:"The address may be wrong or the page has moved. Here is where to go next:",
  links:[["/en","Home","home"],["/en/blog","Blog","news"],["/en/blog?section=food","Know your food","leaf"],["/en/download","Add to your home screen","mobile"],["/app","My dashboard","calendar"],["/en/help","Help","lightbulb"]]},
} as const;

/** `secondary` is the second language on the same page: no badge and a smaller heading. */
export function NotFoundContent({lang,secondary=false}:{lang:"bg"|"en";secondary?:boolean}){
 const t=COPY[lang];
 const id="status-title-"+lang;
 return <section className={"ks-status-page"+(secondary?" ks-status-secondary":"")} aria-labelledby={id}><div className="ks-content-width">
  {!secondary&&<span className="ks-status-code" aria-hidden="true">{t.code}</span>}
  {secondary?<h2 id={id}>{t.title}</h2>:<h1 id={id}>{t.title}</h1>}<p>{t.lead}</p>
  <nav className="ks-status-links" aria-label={lang==="bg"?"Полезни страници":"Useful pages"}>
   {t.links.map(([href,label,icon])=><Link key={href} href={href}><KoIcon name={icon} size={20}/>{label}<KoIcon name="arrow" size={16}/></Link>)}
  </nav>
 </div></section>;
}
