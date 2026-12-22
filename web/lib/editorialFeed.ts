import {matchesQuery,newestFirst,type BlogPost} from "./blog";

/** Bulgarian tags only: the agents store English search tags next to them, and those are not category names. */
const CYRILLIC=/[а-яё]/i;
const sameTag=(a:string,b:string)=>a.toLocaleLowerCase("bg-BG")===b.toLocaleLowerCase("bg-BG");

/** Published kitchen-tricks articles, newest first, narrowed by a search phrase and one tag. */
export function tipPosts(posts:BlogPost[],filter:{query?:string;tag?:string}={}):BlogPost[] {
 const tag=(filter.tag??"").trim();
 return posts.filter(p=>p.section==="tricks")
  .filter(p=>!tag||p.tags.some(t=>sameTag(t,tag)))
  .filter(p=>matchesQuery(p,(filter.query??"").trim().slice(0,80)))
  .sort(newestFirst);
}

/** The tags readers can filter by: the most used first, ties in alphabetical order. */
export function tipTags(posts:BlogPost[],limit=8):string[] {
 const count=new Map<string,number>();
 for(const p of posts) if(p.section==="tricks") for(const t of new Set(p.tags.filter(x=>CYRILLIC.test(x)).map(x=>x.toLocaleLowerCase("bg-BG")))) count.set(t,(count.get(t)??0)+1);
 return [...count].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"bg")).slice(0,limit).map(([t])=>t);
}

export type Chapter={key:string;label:string;posts:BlogPost[]};
const MONTH=new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",month:"long",year:"numeric"});
const MONTH_KEY=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Sofia",year:"numeric",month:"2-digit"});

/** The story of the app: published maintenance notes grouped by Sofia calendar month, newest month and note first. */
export function storyline(posts:BlogPost[]):Chapter[] {
 const chapters:Chapter[]=[];
 for(const p of posts.filter(x=>x.section==="maintenance").sort(newestFirst)) {
  const at=new Date(p.publishedAt),key=MONTH_KEY.format(at);
  const last=chapters[chapters.length-1];
  if(last&&last.key===key) last.posts.push(p); else chapters.push({key,label:MONTH.format(at),posts:[p]});
 }
 return chapters;
}
