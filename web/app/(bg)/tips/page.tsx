import "../../editorial.css";
import type {Metadata} from "next";
import Link from "next/link";
import {AppShell} from "../../../components/AppShell";
import {formatBlogDate,getBlogPosts,postHref,sectionHref} from "../../../lib/blog";
import {tipPosts,tipTags} from "../../../lib/editorialFeed";

export const revalidate=600;
export const metadata:Metadata={title:"Хитрини и техники | КоШиЯм",description:"Практични съвети за планиране, пазаруване и готвене.",alternates:{canonical:"/blog?section=tricks"}};
export default async function TipsPage({searchParams}:{searchParams:Promise<{q?:string;tag?:string}>}){
 const p=await searchParams;
 const query=typeof p.q==="string"?p.q:"",tag=typeof p.tag==="string"?p.tag:"";
 const posts=await getBlogPosts("bg");
 const tags=tipTags(posts),shown=tipPosts(posts,{query,tag});
 return <AppShell><section className="wrap editorial-page">
 <p className="note">КоШиЯм / Полезно</p><h1>Хитрини и техники</h1>
 <p>Малки хитрости за кухнята и пазаруването. Всяка статия е написана по проверени източници и ги посочва накрая.</p>
 <form action="/tips" className="editorial-filters" role="search">
 <label>Търси статии <input name="q" type="search" defaultValue={query} maxLength={80} placeholder="Тема или ключова дума"/></label>
 {tag&&<input type="hidden" name="tag" value={tag}/>}
 <button type="submit" className="btn">Търси</button>
 </form>
 {tags.length>0&&<nav className="editorial-tags" aria-label="Теми"><Link href={query?`/tips?q=${encodeURIComponent(query)}`:"/tips"} aria-current={tag?undefined:"true"}>Всички</Link>
 {tags.map(t=><Link key={t} href={`/tips?tag=${encodeURIComponent(t)}${query?`&q=${encodeURIComponent(query)}`:""}`} aria-current={t===tag.toLocaleLowerCase("bg-BG")?"true":undefined}>{t}</Link>)}</nav>}
 {shown.length?<div className="editorial-grid">{shown.map(a=><article className="card" key={a.slug}><p className="note">{formatBlogDate(a.publishedAt,"bg")} · {a.readingMinutes} мин четене</p><h2><Link href={postHref(a)}>{a.title}</Link></h2><p>{a.summary}</p></article>)}</div>:
 <div className="card" role="status"><h2>{query||tag?"Няма статии по това търсене":"Все още няма публикувани статии"}</h2><p>{query||tag?<Link href="/tips">Покажи всички статии</Link>:"Проверените публикации ще се появят тук. Непотвърдени съвети няма да бъдат показвани."}</p></div>}
 <p><Link href={sectionHref("bg","food")}>Познай храната: как да избираш и съхраняваш продуктите →</Link></p>
 </section></AppShell>;
}
