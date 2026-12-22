import "../../editorial.css";
import type {Metadata} from "next";
import Link from "next/link";
import {AppShell} from "../../../components/AppShell";
import {formatBlogDate,getBlogPosts,postHref} from "../../../lib/blog";
import {storyline} from "../../../lib/editorialFeed";

export const revalidate=600;
export const metadata:Metadata={title:"Промени и подобрения | КоШиЯм",description:"Историята на КоШиЯм: нови функции, поправки и подобрения, обяснени на човешки език.",alternates:{canonical:"/blog?section=maintenance"}};
export default async function ChangelogPage(){
 const chapters=storyline(await getBlogPosts("bg"));
 return <AppShell><section className="wrap editorial-page"><p className="note">КоШиЯм / Развитие</p>
 <h1>Промени и подобрения</h1>
 <p>След всяка одобрена промяна в сайта или приложението тук се появява кратка бележка какво е ново и какво е поправено.</p>
 {chapters.length?chapters.map(c=><section key={c.key} className="editorial-chapter" aria-labelledby={"m"+c.key}><h2 id={"m"+c.key}>{c.label}</h2>
 <ol className="editorial-story">{c.posts.map(n=><li key={n.slug}><p className="note"><time dateTime={n.publishedAt}>{formatBlogDate(n.publishedAt,"bg")}</time></p><h3><Link href={postHref(n)}>{n.title}</Link></h3><p>{n.summary}</p></li>)}</ol></section>):
 <div className="card" role="status"><h2>Все още няма публикувани бележки</h2><p>Първата бележка ще се появи след следващата одобрена промяна.</p></div>}
 </section></AppShell>;
}
