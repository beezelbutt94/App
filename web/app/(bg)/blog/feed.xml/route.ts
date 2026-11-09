import {getPublicUpdates} from "@/lib/publicUpdates";
const esc=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&apos;");
export async function GET(){
 const entries=await getPublicUpdates();
 const items=entries.slice(0,50).map(item=>"<item><title>"+esc(item.title)+"</title><link>"+esc(item.url)+"</link><guid isPermaLink=\"true\">"+esc(item.url)+"</guid><description>"+esc(item.description)+"</description><pubDate>"+new Date(item.publishedAt).toUTCString()+"</pubDate></item>").join("");
 const body='<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Ко Ши Ям? — Новини</title><link>https://koshiyam.app/blog</link><description>Официални версии и планирана поддръжка на КоШиЯм</description><language>bg-BG</language>'+items+'</channel></rss>';
 return new Response(body,{headers:{"Content-Type":"application/rss+xml; charset=utf-8","Cache-Control":"public, max-age=0, s-maxage=600"}});
}
