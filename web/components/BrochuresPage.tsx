import Link from "next/link";
import {KoIcon} from "./KoIcon";
import {getBrochures,shortDate,sofiaToday} from "@/lib/brochures";
import {CHAINS,STORES} from "@/lib/brochure-sources";

const COPY = {
 bg: {eyebrow:"БРОШУРИ НА МАГАЗИНИТЕ", title:"Брошури и каталози на супермаркетите", lead:"Разгледай брошурите на седем вериги в България. До отделните издания ще видиш датите, публикувани от търговеца.",
  directory:"Всички брошури на", issue:"Брошура", edition:"Издание", dates:"Провери периода в брошурата", last:"Последен ден днес", upcoming:"Предстояща", unavailable:"Данните за отделните издания временно са недостъпни. Официалните каталози са достъпни по-долу.",
  note:"Цените и наличностите може да се различават по магазини. Провери условията в брошурата на избраната верига.", plan:"Направи меню от промоциите"},
 en: {eyebrow:"STORE BROCHURES", title:"Supermarket brochures and catalogues in Bulgaria", lead:"Browse the official catalogues of seven Bulgarian grocery chains. Dates beside individual editions are published by the retailer.",
  directory:"All brochures from", issue:"Brochure", edition:"Edition", dates:"Check validity in the brochure", last:"Last day today", upcoming:"Upcoming", unavailable:"Individual editions are temporarily unavailable. The retailers’ official catalogues are linked below.",
  note:"Prices and availability can vary by store. Check the terms in the retailer’s brochure.", plan:"Plan a menu from the offers"},
} as const;

export async function BrochuresPage({lang}:{lang:"bg"|"en"}) {
 const t=COPY[lang],issues=await getBrochures(),today=sofiaToday();
 return <div className="ks-brochures">
  <section className="ks-blog-hero"><div className="ks-content-width">
   <span className="ks-eyebrow"><KoIcon name="news" size={18}/>{t.eyebrow}</span><h1>{t.title}</h1><p>{t.lead}</p>
   <nav className="ks-chip-row" aria-label={t.eyebrow}>{CHAINS.map(chain=><a key={chain} href={"#store-"+chain}><KoIcon name="store" size={16}/>{STORES[chain].name}</a>)}</nav>
  </div></section>
  <div className="ks-content-width ks-brochure-body">
   {issues===null&&<p className="ks-blog-card" role="status">{t.unavailable}</p>}
   {CHAINS.map(chain=>{const store=STORES[chain], list=issues?.filter(b=>b.chain===chain)??[];
    return <section key={chain} id={"store-"+chain} className="ks-brochure-store" aria-labelledby={"st-"+chain}>
     <h2 id={"st-"+chain}><span className="ks-brochure-badge" aria-hidden="true">{store.name.slice(0,1)}</span>{store.name}</h2>
     <p><a href={store.directory} rel="noopener noreferrer" target="_blank">{t.directory} {store.name}</a></p>
     {list.length>0&&<div className="ks-brochure-grid">{list.map((b,i)=><article key={b.key} className="ks-article-card ks-brochure-card">
      <h3><a href={b.url} target="_blank" rel="noopener noreferrer">{b.title || (t.issue+" · "+store.name+(list.length>1?" · "+t.edition+" "+(i+1):""))}</a></h3>
      <p className="ks-article-meta">{b.validFrom&&b.validTo?<><time dateTime={b.validFrom}>{shortDate(b.validFrom)}</time> – <time dateTime={b.validTo}>{shortDate(b.validTo)}</time>{b.validFrom>today?" · "+t.upcoming:b.validTo===today?" · "+t.last:""}</>:t.dates}</p>
     </article>)}</div>}
    </section>;
   })}
   <p className="ks-pricing-note">{t.note}</p><p><Link className="ks-signup" href="/app">{t.plan}<KoIcon name="arrow" size={16}/></Link></p>
  </div>
 </div>;
}
