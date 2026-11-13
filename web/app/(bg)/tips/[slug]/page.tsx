import "../../../editorial.css";
import {notFound} from "next/navigation";
import Link from "next/link";
import {AppShell} from "../../../../components/AppShell";
import {articles,filterPublishedArticles} from "../../../../lib/editorial";
export default async function ArticlePage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const article=filterPublishedArticles(articles).find(a=>a.slug===slug);
 if(!article)notFound();
 return <AppShell><article className="wrap editorial-page">
 <Link href="/tips">← Всички статии</Link><p className="note">{article.category} · {article.publishedAt}</p>
 <h1>{article.title}</h1><p>{article.summary}</p>
 <div className="editorial-article">{article.body.split("\n\n").map((p,i)=><p key={i}>{p}</p>)}</div>
 <h2>Източници</h2><ul>{article.sources.map(u=><li key={u}><a href={u} rel="noopener noreferrer" target="_blank">{u}</a></li>)}</ul>
 </article></AppShell>;
}
