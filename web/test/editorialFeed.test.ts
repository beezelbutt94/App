import {describe,expect,it} from "vitest";
import {parsePost,type BlogPost} from "../lib/blog";
import {readPublished,storyline,tipDestination,tipPosts,tipTags} from "../lib/editorialFeed";

const post=(over:Partial<BlogPost>):BlogPost=>({section:"tricks",locale:"bg",slug:"s",translationKey:"k",title:"Заглавие",summary:"Кратко описание",
 body:{key_points:[],sections:[],quick_tips:[],fun_fact:null},foodCategory:null,tags:[],sources:[],readingMinutes:1,publishedAt:"2026-12-01T08:00:00Z",origin:"agent",...over});
const source={title:"Storing fresh herbs",url:"https://extension.example.edu/herbs",publisher:"Example University Extension"};

const herbs=post({slug:"bilki",title:"Билките като букет",tags:["билки","herbs","съхранение"],sources:[source],publishedAt:"2026-11-13T05:00:00Z",origin:"seed"});
const fridge=post({slug:"hladilnik",title:"Подреден хладилник",tags:["хладилник","Съхранение"],sources:[source],publishedAt:"2026-12-20T05:00:00Z"});
const eggs=post({slug:"yaitsa",section:"food",title:"Пресни яйца",tags:["яйца","съхранение"],sources:[source]});
/** Modelled on the published "ten-minute Sunday plan": a guide to the app's own price, budget and shop features, with no outside source. */
const plan=post({slug:"nedelniyat-plan",title:"Неделният план за 10 минути",summary:"Как да подредиш седмицата с КоШиЯм: промоции, бюджет и списък по магазини.",
 tags:["КоШиЯм","app","планиране"],publishedAt:"2026-12-25T08:30:00Z",origin:"seed"});
const all=[herbs,eggs,plan,fridge];

/** A published row as the database returns it. */
const row=(sources:unknown,over:Record<string,unknown>={})=>({section:"tricks",locale:"bg",slug:"presolena-supa",translation_key:"salty-soup",title:"Пресолена супа",
 summary:"Какво да добавиш, когато супата е пресолена.",body:{key_points:[],sections:[{heading:"Разреди",paragraphs:["Добави вода или несолен бульон."],bullets:[]}],quick_tips:[],fun_fact:null},
 food_category:null,tags:["супа","сол"],sources,reading_minutes:2,published_at:"2026-12-25T06:20:00Z",origin:"agent",...over});
/** The database answering a read with this status and body. */
const answering=(status:number,body:unknown)=>(async()=>new Response(typeof body==="string"?body:JSON.stringify(body),{status})) as unknown as typeof fetch;

describe("tips are published kitchen-tricks articles that cite a source",()=>{
 it("lists only the tricks section, newest first",()=>{
  expect(tipPosts(all).map(p=>p.slug)).toEqual(["hladilnik","bilki"]);
 });
 it("does not list a guide to the app's price and shop features that cites no source",()=>{
  expect(tipPosts([plan])).toEqual([]);
  expect(tipPosts(all,{query:"план"})).toEqual([]);
 });
 it("does not count a source whose link did not survive the safety check",()=>{
  const unusable=parsePost(row([{title:"Insecure",url:"http://example.org/soup",publisher:"Example"},{title:"With a password",url:"https://user:secret@example.org/soup",publisher:"Example"},{title:"No link",publisher:"Example"}]));
  const cited=parsePost(row([{title:"Insecure",url:"http://example.org/soup",publisher:"Example"},{title:"Too salty",url:"https://food.example.org/soup",publisher:"Example Food Agency"}]));
  expect(unusable?.slug).toBe("presolena-supa");
  expect(tipPosts([unusable!])).toEqual([]);
  expect(tipPosts([cited!]).map(p=>p.sources.map(s=>s.url))).toEqual([["https://food.example.org/soup"]]);
 });
 it("narrows by a search phrase and by a tag, whatever the letter case",()=>{
  expect(tipPosts(all,{query:"букет"}).map(p=>p.slug)).toEqual(["bilki"]);
  expect(tipPosts(all,{tag:"СЪХРАНЕНИЕ"}).map(p=>p.slug)).toEqual(["hladilnik","bilki"]);
  expect(tipPosts(all,{tag:"билки",query:"хладилник"})).toEqual([]);
  expect(tipPosts(all,{tag:"  ",query:"  "})).toHaveLength(2);
 });
 it("offers Bulgarian tags only, most used first, and ignores other sections",()=>{
  expect(tipTags(all)).toEqual(["съхранение","билки","хладилник"]);
  expect(tipTags(all,1)).toEqual(["съхранение"]);
  expect(tipTags([eggs])).toEqual([]);
 });
 it("offers no tag that would lead to an empty list",()=>{
  expect(tipTags([plan])).toEqual([]);
  expect(tipTags(all)).not.toContain("планиране");
 });
});

describe("reading what is published, without the bundled articles",()=>{
 it("asks for the published rows of one language and one section",async()=>{
  let asked="";
  await readPublished("bg","tricks",(async(input:RequestInfo|URL)=>{asked=String(input);return new Response("[]",{status:200});}) as typeof fetch);
  const query=new URL(asked).searchParams;
  expect([new URL(asked).pathname,query.get("status"),query.get("locale"),query.get("section")]).toEqual(["/rest/v1/blog_posts","eq.published","eq.bg","eq.tricks"]);
 });
 it("returns exactly the published articles of a healthy read, newest first",async()=>{
  const older=row([source],{slug:"krushi-v-plik",translation_key:"pears",published_at:"2026-12-20T07:00:00Z"});
  const read=await readPublished("bg","tricks",answering(200,[older,row([source])]));
  expect(read.state).toBe("ok");
  expect(read.posts.map(p=>p.slug)).toEqual(["presolena-supa","krushi-v-plik"]);
 });
 it("reports a healthy read with nothing published as empty, not as the bundled articles",async()=>{
  expect(await readPublished("bg","tricks",answering(200,[]))).toEqual({state:"ok",posts:[]});
 });
 it.each([
  ["the database answers with an error",answering(503,{message:"upstream unavailable"})],
  ["the answer is not a list",answering(200,{message:"unexpected"})],
  ["the answer is not JSON",answering(200,"<html>gateway</html>")],
  ["the request fails",(async()=>{throw new TypeError("fetch failed");}) as unknown as typeof fetch],
 ])("reports the read as unavailable, with no bundled article, when %s",async(_case,fetcher)=>{
  expect(await readPublished("bg","tricks",fetcher)).toEqual({state:"unavailable",posts:[]});
 });
});

describe("an address under /tips leads to the article on the blog",()=>{
 const healthy={state:"ok" as const,posts:[herbs,plan,eggs]};
 it("sends a tip to its one address on the blog",()=>{
  expect(tipDestination(healthy,"bilki")).toEqual({to:"article",href:"/blog/bilki"});
 });
 it("sends an English tip to the English blog",()=>{
  const english=post({locale:"en",slug:"herbs-like-flowers",sources:[source]});
  expect(tipDestination({state:"ok",posts:[english]},"herbs-like-flowers")).toEqual({to:"article",href:"/en/blog/herbs-like-flowers"});
 });
 it.each([
  ["a published article that cites no source","nedelniyat-plan"],
  ["an article of another section","yaitsa"],
  ["an address nobody published","nyama-takava"],
  ["a malformed address","../Bilki"],
 ])("answers that %s is not a tip",(_case,slug)=>{
  expect(tipDestination(healthy,slug)).toEqual({to:"missing"});
 });
 it("does not call an address missing while the read is unavailable",()=>{
  expect(tipDestination({state:"unavailable",posts:[]},"bilki")).toEqual({to:"list"});
 });
 it("still calls a malformed address missing while the read is unavailable",()=>{
  expect(tipDestination({state:"unavailable",posts:[]},"../Bilki")).toEqual({to:"missing"});
 });
});

describe("articles about changes are grouped by the month they were published",()=>{
 const note=(slug:string,publishedAt:string)=>post({section:"maintenance",slug,publishedAt});
 it("groups them by Sofia month, newest month and article first, and leaves other sections out",()=>{
  const chapters=storyline([note("a","2026-11-13T05:00:00Z"),herbs,note("c","2026-12-22T00:07:00Z"),note("b","2026-12-02T10:00:00Z")]);
  expect(chapters.map(c=>[c.key,c.posts.map(p=>p.slug)])).toEqual([["2026-12",["c","b"]],["2026-11",["a"]]]);
  expect(chapters[0].label).toMatch(/декември 2026/);
 });
 it("puts an article published late on the last UTC day of a month into the next Sofia month",()=>{
  expect(storyline([note("x","2026-11-30T22:30:00Z")])[0].key).toBe("2026-12");
 });
 it("is empty when nothing is published",()=>{
  expect(storyline([herbs,eggs])).toEqual([]);
 });
});
