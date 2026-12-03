import Link from "next/link";
import {KoIcon,type IconName} from "./KoIcon";
import {BlogList,type BlogCardItem} from "./BlogList";
import {BLOG_SECTIONS,FOOD_CATEGORIES,SECTION_COPY,blogBase,formatBlogDate,postHref,sectionHref,
 type BlogLang,type BlogPost,type BlogSection,type FoodCategory} from "@/lib/blog";
import type {PublicUpdate} from "@/lib/publicUpdates";
import {formatMaintenanceDateTime} from "@/lib/blogTime";

const COPY={
 bg:{eyebrow:"БЛОГЪТ НА КО ШИ ЯМ?",h1:"Новини, трикове и всичко за храната.",lead:"Три раздела, които агентите ни поддържат всеки ден: какво ново в приложението, забавни кухненски трикове и енциклопедия за избора на качествена храна.",
  all:"Всички",categories:"Категории храни",rss:"Абонирай се за RSS",how:"Как се пишат статиите",howText:"Агентите търсят в Google само надеждни източници (здравни и агенции по храните, университети, официални стандарти), пишат собствен текст и посочват връзки към източниците. Публикува се само статия, която мине автоматичните проверки за безопасност и източници; останалите чакат преглед от човек.",
  disclaimer:"Не е медицински съвет. При алергии и бебешко хранене се консултирай със специалист.",guides:"Още идеи и техники",app:"Приложението",appText:"Сложи наученото в меню за седмицата и списък за пазаруване.",download:"Изтегли за Android",
  release:"Нова версия",maint:"Планирана поддръжка",maintDone:"Приключила поддръжка",change:"Промяна",fix:"Поправка",feature:"Нова функция",period:"Период"},
 en:{eyebrow:"THE KOSHIYAM BLOG",h1:"News, tricks and everything about food.",lead:"Three sections our agents keep up to date: what is new in the app, fun kitchen tricks and an encyclopedia for choosing quality food.",
  all:"All",categories:"Food categories",rss:"Subscribe via RSS",how:"How articles are made",howText:"The agents search Google for trusted sources only (health and food-safety agencies, universities, official standards), write their own text and link to the sources. An article is published only when it passes the automatic safety and source checks; anything else waits for a human review.",
  disclaimer:"Not medical advice. For allergies and baby feeding, ask a specialist.",guides:"More ideas and techniques",app:"The app",appText:"Turn what you learn into a weekly menu and shopping list.",download:"Download for Android",
  release:"New version",maint:"Planned maintenance",maintDone:"Maintenance finished",change:"Change",fix:"Fix",feature:"New feature",period:"Period"},
} as const;

const searchText=(lang:BlogLang,...parts:string[])=>parts.join(" ").toLocaleLowerCase(lang==="bg"?"bg-BG":"en-GB");

function postCard(post:BlogPost,lang:BlogLang):BlogCardItem{
 const t=COPY[lang];
 const cat=post.foodCategory?FOOD_CATEGORIES[post.foodCategory]:null;
 const kind:{badge:string;icon:IconName}=post.section==="maintenance"
  ?(post.tags.includes("fix")?{badge:t.fix,icon:"shield"}:post.tags.includes("feature")?{badge:t.feature,icon:"check"}:{badge:t.change,icon:"settings"})
  :post.section==="tricks"?{badge:SECTION_COPY.tricks[lang].tab,icon:"lightbulb"}:{badge:cat?cat[lang]:SECTION_COPY.food[lang].tab,icon:"leaf"};
 return {key:post.slug,href:postHref(post),title:post.title,summary:post.summary,badge:kind.badge,badgeIcon:kind.icon,emoji:cat?.emoji,
  date:formatBlogDate(post.publishedAt,lang),dateIso:post.publishedAt,minutes:post.readingMinutes,tags:post.tags,
  searchText:searchText(lang,post.title,post.summary,...post.tags,cat?cat[lang]:"")};
}

function updateCard(u:PublicUpdate,lang:BlogLang):BlogCardItem{
 const t=COPY[lang];
 const badge=u.type==="release"?t.release:u.status==="completed"?t.maintDone:t.maint;
 const window=u.startsAt&&u.endsAt?` ${t.period}: ${formatMaintenanceDateTime(u.startsAt)} – ${formatMaintenanceDateTime(u.endsAt)}.`:"";
 return {key:u.url,href:u.url,external:true,title:u.title,summary:(u.description+window).trim(),badge,badgeIcon:u.type==="release"?"check":"clock",
  date:formatBlogDate(u.publishedAt,lang),dateIso:u.publishedAt,tags:[],searchText:searchText(lang,u.title,u.description)};
}

export function BlogHome({lang,section,category,posts,updates}:{lang:BlogLang;section:BlogSection|"all";category:FoodCategory|null;posts:BlogPost[];updates:PublicUpdate[]}){
 const t=COPY[lang];
 const s=section==="all"
  ? (lang==="bg"?{title:"Всички статии",lead:"Избери статия за готвене, пазаруване или новостите в КоШиЯм."}:{title:"All articles",lead:"Browse articles about cooking, grocery shopping and updates to KoShiYam."})
  : SECTION_COPY[section][lang];
 const inSection=section==="all"?posts:posts.filter(p=>p.section===section);
 const counts=new Map<string,number>();
 for(const p of posts) if(p.section==="food"&&p.foodCategory) counts.set(p.foodCategory,(counts.get(p.foodCategory)??0)+1);
 const items:BlogCardItem[]=section==="maintenance"
  ?[...inSection.map(p=>postCard(p,lang)),...updates.map(u=>updateCard(u,lang))].sort((a,b)=>Date.parse(b.dateIso)-Date.parse(a.dateIso))
  :inSection.filter(p=>!category||p.foodCategory===category).map(p=>postCard(p,lang));
 return <>
  <section className="ks-blog-hero"><div className="ks-content-width">
   <span className="ks-eyebrow"><KoIcon name="news" size={18}/>{t.eyebrow}</span>
   <h1>{t.h1}</h1><p>{t.lead}</p>
  </div></section>
  <div className="ks-blog-panel">
   <nav className="ks-blog-tabs ks-blog-tabs-3" aria-label={lang==="bg"?"Раздели на блога":"Blog sections"}>
    <Link href={blogBase(lang)} aria-current={section==="all"?"page":undefined}><KoIcon name="book" size={18}/>{lang==="bg"?"Всички статии":"All articles"}</Link>
    {BLOG_SECTIONS.map(key=>{const c=SECTION_COPY[key][lang];return <Link key={key} href={sectionHref(lang,key)} aria-current={key===section?"page":undefined}>
     <KoIcon name={c.icon as IconName} size={18}/><span>{c.tab}</span></Link>;})}
   </nav>
   <div className="ks-blog-grid"><section aria-labelledby="blog-section-title">
    <header className="ks-blog-section-head"><h2 id="blog-section-title">{s.title}</h2><p>{s.lead}</p></header>
    {section==="food"&&<nav className="ks-chip-row" aria-label={t.categories}>
     <Link href={sectionHref(lang,"food")} aria-current={!category?"page":undefined}>{t.all}</Link>
     {(Object.keys(FOOD_CATEGORIES) as FoodCategory[]).map(key=><Link key={key} href={sectionHref(lang,"food",key)} aria-current={key===category?"page":undefined}>
      <span aria-hidden="true">{FOOD_CATEGORIES[key].emoji}</span>{FOOD_CATEGORIES[key][lang]}{counts.get(key)?<small>{counts.get(key)}</small>:null}</Link>)}
    </nav>}
    <BlogList key={section+(category??"")} items={items} lang={lang} layout={section==="maintenance"?"list":"grid"}/>
   </section>
   <aside className="ks-blog-aside">
    <KoIcon name="shield" size={26}/><h2>{t.how}</h2><p>{t.howText}</p><small>{t.disclaimer}</small>
    <hr/>
    <KoIcon name="mail" size={26}/><p><Link href={blogBase(lang)+"/feed.xml"}>{t.rss} <KoIcon name="arrow" size={17}/></Link></p>
    <p><Link href={lang === "en" ? "/en/guides" : "/guides"}>{t.guides} <KoIcon name="arrow" size={17}/></Link></p>
    {lang==="bg"&&section==="all"&&<p><Link href="/guides/sedmichno-menyu-za-semeystvo">Седмично меню за четирима със списък за пазаруване</Link></p>}
    <hr/>
    <KoIcon name="mobile" size={26}/><h2>{t.app}</h2><p>{t.appText}</p>
    <Link className="ks-aside-cta" href={lang==="en"?"/en/download":"/download"}>{t.download} <KoIcon name="arrow" size={17}/></Link>
   </aside></div>
  </div>
 </>;
}
