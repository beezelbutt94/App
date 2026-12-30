import "../../editorial.css";
import type {Metadata} from "next";
import Link from "next/link";
import {AppShell} from "../../../components/AppShell";
import {formatBlogDate,postHref,sectionHref} from "../../../lib/blog";
import {readPublished,tipPosts,tipTags} from "../../../lib/editorialFeed";

export const revalidate=600;
export const metadata:Metadata={title:"Хитрини и техники | КоШиЯм",description:"Практични съвети за планиране, пазаруване и готвене.",alternates:{canonical:"/blog?section=tricks"}};
export default async function TipsPage({searchParams}:{searchParams:Promise<{q?:string;tag?:string}>}){
 const p=await searchParams;
 const query=typeof p.q==="string"?p.q:"",tag=typeof p.tag==="string"?p.tag:"";
 const feed=await readPublished("bg","tricks");
 const tags=tipTags(feed.posts),shown=tipPosts(feed.posts,{query,tag});
 return <AppShell><section className="wrap editorial-page">
 <p className="note">КоШиЯм / Полезно</p><h1>Хитрини и техники</h1>
 <p>Малки хитрости за кухнята и пазаруването. Тук са само публикуваните статии, които посочват източниците си накрая.</p>
 <form action="/tips" className="editorial-filters" role="search">
 <label>Търси статии <input name="q" type="search" defaultValue={query} maxLength={80} placeholder="Тема или ключова дума"/></label>
 {tag&&<input type="hidden" name="tag" value={tag}/>}
 <button type="submit" className="btn">Търси</button>
 </form>
 {tags.length>0&&<nav className="editorial-tags" aria-label="Теми"><Link href={query?`/tips?q=${encodeURIComponent(query)}`:"/tips"} aria-current={tag?undefined:"true"}>Всички</Link>
 {tags.map(t=><Link key={t} href={`/tips?tag=${encodeURIComponent(t)}${query?`&q=${encodeURIComponent(query)}`:""}`} aria-current={t===tag.toLocaleLowerCase("bg-BG")?"true":undefined}>{t}</Link>)}</nav>}
 {feed.state==="unavailable"?<div className="card" role="status"><h2>Статиите са временно недостъпни</h2><p>В момента не можем да проверим кои статии са публикувани. Опитай отново след малко.</p></div>:
 shown.length?<div className="editorial-grid">{shown.map(a=><article className="card" key={a.slug}><p className="note">{formatBlogDate(a.publishedAt,"bg")} · {a.readingMinutes} мин четене</p><h2><Link href={postHref(a)}>{a.title}</Link></h2><p>{a.summary}</p></article>)}</div>:
 <div className="card" role="status"><h2>{query||tag?"Няма статии по това търсене":"Все още няма публикувани статии"}</h2><p>{query||tag?<Link href="/tips">Покажи всички статии</Link>:"Тук ще се появят публикуваните статии, които посочват източниците си."}</p></div>}
 <p><Link href={sectionHref("bg","food")}>Познай храната: как да избираш и съхраняваш продуктите →</Link></p>
 </section></AppShell>;
}
