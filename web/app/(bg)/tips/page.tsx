import "../../editorial.css";
import Link from "next/link";
import {AppShell} from "../../../components/AppShell";
import {articles,filterPublishedArticles} from "../../../lib/editorial";

export const metadata={title:"Хитрини и техники | КоШиЯм",description:"Практични съвети за планиране, пазаруване и готвене."};
const categories=["Бюджет и спестяване","Техники за готвене","Съхранение и безопасност","Планиране","Сезонни продукти","Умни покупки","Семейно хранене"];
export default async function BlogPage({searchParams}:{searchParams:Promise<{category?:string;q?:string}>}){
 const p=await searchParams;
 const filtered=filterPublishedArticles(articles,{category:p.category,query:p.q});
 return <AppShell><section className="wrap editorial-page">
 <p className="note">КоШиЯм / Полезно</p><h1>Хитрини и техники</h1>
 <p>Практични статии за хранене, разумно пазаруване и по-малко разхищение.</p>
 <form action="/blog" className="editorial-filters" role="search">
 <label>Търси статии <input name="q" type="search" defaultValue={p.q??""} placeholder="Тема или ключова дума"/></label>
 <label>Категория <select name="category" defaultValue={p.category??""}><option value="">Всички категории</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
 <button type="submit" className="btn">Търси</button>
 </form>
 {filtered.length?<div className="editorial-grid">{filtered.map(a=><article className="card" key={a.slug}><p className="note">{a.category} · {a.publishedAt}</p><h2><Link href={`/tips/${a.slug}`}>{a.title}</Link></h2><p>{a.summary}</p></article>)}</div>:
 <div className="card" role="status"><h2>Все още няма публикувани статии</h2><p>Проверените публикации ще се появят тук. Непотвърдени съвети няма да бъдат показвани.</p></div>}
 </section></AppShell>;
}
