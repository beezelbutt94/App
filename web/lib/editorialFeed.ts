import {matchesQuery,newestFirst,parsePost,postHref,type BlogLang,type BlogPost,type BlogSection} from "./blog";
import {SUPABASE_ANON_KEY,SUPABASE_URL} from "./config";

/**
 * What the database says is published. `unavailable` means the read failed, so nothing is known about what is
 * published: the page says so and shows none of the articles shipped with the site in their place, because one of
 * them may have been withdrawn since. A healthy read with no rows is `ok` with an empty list.
 */
export type Published={state:"ok";posts:BlogPost[]}|{state:"unavailable";posts:[]};
const UNAVAILABLE:Published={state:"unavailable",posts:[]};
/** The columns parsePost reads; the same ones the blog loads. */
const COLUMNS="section,locale,slug,translation_key,title,summary,body,food_category,tags,sources,reading_minutes,published_at,origin";

/** The published articles of one language and section, newest first, straight from the database. */
export async function readPublished(lang:BlogLang,section:BlogSection,fetcher:typeof fetch=fetch):Promise<Published> {
 const url=`${SUPABASE_URL}/rest/v1/blog_posts?select=${COLUMNS}&status=eq.published&locale=eq.${lang}&section=eq.${section}&order=published_at.desc&limit=500`;
 try {
  const res=await fetcher(url,{headers:{apikey:SUPABASE_ANON_KEY,Authorization:`Bearer ${SUPABASE_ANON_KEY}`},next:{revalidate:600,tags:["blog"]},signal:AbortSignal.timeout(8000)} as RequestInit);
  if(!res.ok) return UNAVAILABLE;
  const rows:unknown=await res.json();
  if(!Array.isArray(rows)) return UNAVAILABLE;
  return {state:"ok",posts:rows.map(parsePost).filter((p):p is BlogPost=>p!==null).sort(newestFirst)};
 } catch {
  return UNAVAILABLE;
 }
}

/** Bulgarian tags only: the agents store English search tags next to them, and those are not category names. */
const CYRILLIC=/[а-яё]/i;
const sameTag=(a:string,b:string)=>a.toLocaleLowerCase("bg-BG")===b.toLocaleLowerCase("bg-BG");

/**
 * A tip is a published kitchen-tricks article that still cites at least one source after its links were checked.
 * An article about the app itself cites none, so it stays on the blog and is not offered here.
 * This says where an article's facts come from. It does not say that an editor reviewed it.
 */
export const isTip=(p:BlogPost):boolean=>p.section==="tricks"&&p.sources.length>0;

/** Tips, newest first, narrowed by a search phrase and one tag. */
export function tipPosts(posts:BlogPost[],filter:{query?:string;tag?:string}={}):BlogPost[] {
 const tag=(filter.tag??"").trim();
 return posts.filter(isTip)
  .filter(p=>!tag||p.tags.some(t=>sameTag(t,tag)))
  .filter(p=>matchesQuery(p,(filter.query??"").trim().slice(0,80)))
  .sort(newestFirst);
}

/** The tags readers can filter by, taken from the tips only: the most used first, ties in alphabetical order. */
export function tipTags(posts:BlogPost[],limit=8):string[] {
 const count=new Map<string,number>();
 for(const p of posts.filter(isTip)) for(const t of new Set(p.tags.filter(x=>CYRILLIC.test(x)).map(x=>x.toLocaleLowerCase("bg-BG")))) count.set(t,(count.get(t)??0)+1);
 return [...count].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"bg")).slice(0,limit).map(([t])=>t);
}

const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/**
 * Where an address under /tips leads. A tip has one address, its article on the blog. Anything else is missing,
 * except while the read is unavailable: then nothing is known about the article, so the reader is sent to the list,
 * which says so, instead of being told the address is gone.
 */
export function tipDestination(read:Published,slug:string):{to:"article";href:string}|{to:"list"}|{to:"missing"} {
 if(!SLUG.test(slug)||slug.length>90) return {to:"missing"};
 if(read.state==="unavailable") return {to:"list"};
 const post=read.posts.find(p=>p.slug===slug);
 return post&&isTip(post)?{to:"article",href:postHref(post)}:{to:"missing"};
}

export type Chapter={key:string;label:string;posts:BlogPost[]};
const MONTH=new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",month:"long",year:"numeric"});
const MONTH_KEY=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Sofia",year:"numeric",month:"2-digit"});

/**
 * The blog's articles about changes, grouped by the Sofia calendar month the article was published, newest first.
 * These are articles, written when a change was approved. They are not records of a deployment: see releaseDays
 * in ./editorial for those.
 */
export function storyline(posts:BlogPost[]):Chapter[] {
 const chapters:Chapter[]=[];
 for(const p of posts.filter(x=>x.section==="maintenance").sort(newestFirst)) {
  const at=new Date(p.publishedAt),key=MONTH_KEY.format(at);
  const last=chapters[chapters.length-1];
  if(last&&last.key===key) last.posts.push(p); else chapters.push({key,label:MONTH.format(at),posts:[p]});
 }
 return chapters;
}
