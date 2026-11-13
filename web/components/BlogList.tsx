"use client";
import {useMemo,useState} from "react";
import {KoIcon,type IconName} from "./KoIcon";

/** One card in a blog list. Built on the server, so only plain, already-validated values reach the browser. */
export interface BlogCardItem {
 key:string;href:string;external?:boolean;title:string;summary:string;badge:string;badgeIcon:IconName;emoji?:string;
 date:string;dateIso:string;minutes?:number;tags:string[];searchText:string;
}
const COPY={
 bg:{search:"Търси статия…",label:"Търси в раздела",none:"Няма намерени статии",noneHint:"Опитай друга дума или друга категория.",empty:"Скоро тук",emptyHint:"Агентът подготвя първите статии за този раздел. Провери отново след няколко дни.",min:"мин четене",source:"Официален източник",read:"Прочети"},
 en:{search:"Search articles…",label:"Search this section",none:"No articles found",noneHint:"Try another word or category.",empty:"Coming soon",emptyHint:"The agent is preparing the first articles for this section. Check back in a few days.",min:"min read",source:"Official source",read:"Read"},
} as const;

export function BlogList({items,lang,layout="grid"}:{items:BlogCardItem[];lang:"bg"|"en";layout?:"grid"|"list"}){
 const t=COPY[lang],locale=lang==="bg"?"bg-BG":"en-GB";
 const [query,setQuery]=useState("");
 const shown=useMemo(()=>{
  const words=query.toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
  return words.length?items.filter(i=>words.every(w=>i.searchText.includes(w))):items;
 },[items,query,locale]);
 return <>
  {items.length>3&&<label className="ks-search"><KoIcon name="search" size={19}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} aria-label={t.label}/></label>}
  <div className={layout==="grid"?"ks-article-grid":"ks-article-list"} aria-live="polite">
   {items.length===0?<div className="ks-blog-card ks-article-empty" role="status"><KoIcon name="clock" size={26}/><h2>{t.empty}</h2><p>{t.emptyHint}</p></div>:
    shown.length===0?<div className="ks-blog-card ks-article-empty" role="status"><KoIcon name="search" size={26}/><h2>{t.none}</h2><p>{t.noneHint}</p></div>:
    shown.map(i=><article className="ks-article-card" key={i.key}>
     <div className="ks-article-card-top">
      {i.emoji?<span className="ks-article-emoji" aria-hidden="true">{i.emoji}</span>:<span className="ks-article-emoji ks-article-emoji-icon" aria-hidden="true"><KoIcon name={i.badgeIcon} size={22}/></span>}
      <span className="ks-article-badge"><KoIcon name={i.badgeIcon} size={14}/>{i.badge}</span>
     </div>
     <h2><a href={i.href} {...(i.external?{target:"_blank",rel:"noopener noreferrer"}:{})}>{i.title}</a></h2>
     <p>{i.summary}</p>
     <div className="ks-article-meta"><time dateTime={i.dateIso}>{i.date}</time>{i.minutes?<span>· {i.minutes} {t.min}</span>:null}</div>
     {i.tags.length>0&&<ul className="ks-article-tags" aria-label="Tags">{i.tags.slice(0,4).map(tag=><li key={tag}>#{tag}</li>)}</ul>}
     <span className="ks-article-more" aria-hidden="true">{i.external?t.source:t.read}<KoIcon name="arrow" size={16}/></span>
    </article>)}
  </div>
 </>;
}
