import Link from "next/link";
import {KoIcon} from "./KoIcon";
import {getBrochures,shortDate,sofiaToday} from "@/lib/brochures";

const COPY={
 bg:{eyebrow:"БРОШУРИ ТАЗИ СЕДМИЦА",title:"Брошурите на магазините, на едно място.",lead:"Актуалните седмични брошури от официалните сайтове на веригите. Списъкът се обновява всяка сутрин: новите се добавят, изтеклите изчезват сами.",
  open:"Отвори брошурата",valid:"Валидна",until:"до",today:"последен ден днес",soon:"предстои",empty:"Още няма заредени брошури за тази седмица",emptyText:"Агентът проверява сайтовете на веригите всяка сутрин. Междувременно виж промоциите директно в менюто си.",
  error:"Брошурите временно не могат да се заредят.",note:"Брошурите са на сайтовете на самите вериги. Цените и наличностите може да се различават по магазини.",plan:"Направи меню от промоциите",app:"/app"},
 en:{eyebrow:"THIS WEEK'S BROCHURES",title:"Store brochures in one place.",lead:"The current weekly brochures from the chains' official websites. The list refreshes every morning: new ones are added, expired ones disappear.",
  open:"Open brochure",valid:"Valid",until:"until",today:"last day today",soon:"upcoming",empty:"No brochures loaded for this week yet",emptyText:"The agent checks the chains' websites every morning. Meanwhile your menu already uses the current offers.",
  error:"Brochures cannot be loaded right now.",note:"Brochures live on the chains' own websites. Prices and availability may differ by store.",plan:"Plan a menu from the offers",app:"/app"},
} as const;

export async function BrochuresPage({lang}:{lang:"bg"|"en"}){
 const t=COPY[lang],groups=await getBrochures(),today=sofiaToday();
 return <div className="ks-brochures">
  <section className="ks-blog-hero"><div className="ks-content-width">
   <span className="ks-eyebrow"><KoIcon name="news" size={18}/>{t.eyebrow}</span><h1>{t.title}</h1><p>{t.lead}</p>
   {groups&&groups.length>0&&<nav className="ks-chip-row" aria-label={t.eyebrow}>{groups.map(g=><a key={g.store} href={"#"+encodeURIComponent(g.store)}><KoIcon name="store" size={16}/>{g.store}<small>{g.items.length}</small></a>)}</nav>}
  </div></section>
  <div className="ks-content-width ks-brochure-body">
   {groups===null&&<p className="ks-blog-card" role="alert">{t.error}</p>}
   {groups&&groups.length===0&&<div className="ks-blog-card ks-article-empty" role="status"><KoIcon name="clock" size={26}/><h2>{t.empty}</h2><p>{t.emptyText}</p></div>}
   {groups?.map(g=><section key={g.store} id={encodeURIComponent(g.store)} className="ks-brochure-store" aria-labelledby={"st-"+g.store}>
    <h2 id={"st-"+g.store}><span className="ks-brochure-badge" aria-hidden="true">{g.store.slice(0,1)}</span>{g.store}</h2>
    <div className="ks-brochure-grid">{g.items.map(b=>{const upcoming=b.validFrom>today,last=b.validTo===today;return <article key={b.id} className="ks-article-card ks-brochure-card">
     <span className="ks-article-badge"><KoIcon name="calendar" size={14}/>{upcoming?t.soon:last?t.today:`${t.valid} ${t.until} ${shortDate(b.validTo)}`}</span>
     <h3><a href={b.url} target="_blank" rel="noopener noreferrer">{b.title}</a></h3>
     <p className="ks-article-meta">{shortDate(b.validFrom)} – {shortDate(b.validTo)}</p>
     <span className="ks-article-more" aria-hidden="true">{t.open}<KoIcon name="arrow" size={16}/></span>
    </article>;})}</div>
   </section>)}
   <p className="ks-pricing-note">{t.note}</p>
   <p><Link className="ks-signup" href={t.app}>{t.plan}<KoIcon name="arrow" size={16}/></Link></p>
  </div>
 </div>;
}
