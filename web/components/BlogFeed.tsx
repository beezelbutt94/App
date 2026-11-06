"use client";
import {useMemo,useState} from "react";
import type {PublicUpdate} from "@/lib/publicUpdates";
import {KoIcon} from "./KoIcon";
import {formatMaintenanceDateTime} from "@/lib/blogTime";
type Tab="changes"|"maintenance";
const date=(value:string)=>new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",day:"numeric",month:"long",year:"numeric"}).format(new Date(value));
export function BlogFeed({updates,initialTab="changes"}:{updates:PublicUpdate[];initialTab?:Tab}){
 const [tab,setTab]=useState<Tab>(initialTab);
 const [query,setQuery]=useState("");
 const records=useMemo(()=>updates.filter(x=>(tab==="maintenance"?x.type==="maintenance":x.type==="release")
  &&(x.title+" "+x.description).toLocaleLowerCase("bg-BG").includes(query.trim().toLocaleLowerCase("bg-BG"))),[updates,tab,query]);
 return <>
 <div className="ks-blog-tabs" role="tablist" aria-label="Раздели на блога">
  <button type="button" role="tab" aria-controls="blog-posts" aria-selected={tab==="changes"} onClick={()=>setTab("changes")}>Промени и версии</button>
  <button type="button" role="tab" aria-controls="blog-posts" aria-selected={tab==="maintenance"} onClick={()=>setTab("maintenance")}>Планирана поддръжка</button>
 </div>
 <label className="ks-search"><KoIcon name="search" size={19}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)}
  placeholder={tab==="changes"?"Търси сред версиите и промените…":"Търси съобщения за поддръжка…"} aria-label="Търси в блога"/></label>
 <div id="blog-posts" role="tabpanel" aria-live="polite">
 {records.length===0?<div className="ks-blog-card" role="status"><h2>Няма потвърдени публикации</h2><p>{query?"Опитай друга дума за търсене.":"Показват се само официално публикувани версии и обявления. При временно недостъпен източник няма да показваме предполагаеми съобщения."}</p></div>:
 records.map((update,i)=><article className="ks-blog-card" key={update.url+"-"+i}>
   <span className="ks-eyebrow"><KoIcon name={update.type==="release"?"check":"clock"} size={16}/>{update.type==="release"?"Публикувана версия":update.status==="completed"?"Приключила поддръжка":"Обявена поддръжка"}</span>
   <h2>{update.title}</h2><p className="note"><time dateTime={update.publishedAt}>{date(update.publishedAt)}</time></p>
   <p>{update.description}</p>
   {update.startsAt&&update.endsAt&&<p><strong>Период:</strong> <time dateTime={update.startsAt}>{formatMaintenanceDateTime(update.startsAt)}</time> – <time dateTime={update.endsAt}>{formatMaintenanceDateTime(update.endsAt)}</time></p>}
   <a href={update.url} target="_blank" rel="noopener noreferrer">Официален източник <KoIcon name="arrow" size={17}/></a>
 </article>)}
 </div>
 </>;
}
