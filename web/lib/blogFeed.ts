import {getBlogPosts,postHref,SECTION_COPY,type BlogLang} from "./blog";
import {getPublicUpdates} from "./publicUpdates";
const BASE="https://koshiyam.app";
const esc=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&apos;");
type Item={title:string;link:string;description:string;date:string;category:string};

/** RSS 2.0 for one language: blog articles of all three sections plus official releases and maintenance notices. */
export async function blogRss(lang:BlogLang):Promise<Response>{
 const [posts,updates]=await Promise.all([getBlogPosts(lang),getPublicUpdates()]);
 const items:Item[]=[
  ...posts.map(p=>({title:p.title,link:BASE+postHref(p),description:p.summary,date:p.publishedAt,category:SECTION_COPY[p.section][lang].tab})),
  ...updates.map(u=>({title:u.title,link:u.url,description:u.description,date:u.publishedAt,category:SECTION_COPY.maintenance[lang].tab})),
 ].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,60);
 const self=BASE+(lang==="en"?"/en/blog":"/blog");
 const body='<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>'+(lang==="en"?"KoShiYam — Blog":"Ко Ши Ям? — Блог")+"</title><link>"+self+"</link><description>"+
  (lang==="en"?"Maintenance notes, kitchen tricks and food knowledge from KoShiYam":"Поддръжка, кухненски трикове и знания за храната от КоШиЯм")+"</description><language>"+(lang==="en"?"en-GB":"bg-BG")+"</language>"+
  items.map(i=>"<item><title>"+esc(i.title)+"</title><link>"+esc(i.link)+'</link><guid isPermaLink="true">'+esc(i.link)+"</guid><category>"+esc(i.category)+"</category><description>"+esc(i.description)+"</description><pubDate>"+new Date(i.date).toUTCString()+"</pubDate></item>").join("")+
  "</channel></rss>";
 return new Response(body,{headers:{"Content-Type":"application/rss+xml; charset=utf-8","Cache-Control":"public, max-age=0, s-maxage=600"}});
}
