export type Article = {
  slug:string; title:string; summary:string; body:string; category:string;
  publishedAt:string; status:"draft"|"review"|"published"; sources:string[];
};
export type ReleaseNote = {
  id:string; title:string; date:string; kind:"feature"|"fix"|"improvement"|"known-issue";
  status:"planned"|"deployed"; deploymentUrl:string; description?:string;
};
// Never invent blog posts or release notes. Source data is empty until the
// reviewed publishing workflow supplies real, approved records.
export const articles:Article[]=[];
export const releases:ReleaseNote[]=[];
export function filterPublishedArticles(items:Article[], filter:{category?:string;query?:string}={}):Article[]{
 const query=(filter.query??"").toLocaleLowerCase("bg").trim();
 return items.filter(a=>a.status==="published" && !!a.publishedAt && a.sources.length>0)
   .filter(a=>!filter.category||a.category===filter.category)
   .filter(a=>!query||(a.title+" "+a.summary+" "+a.category).toLocaleLowerCase("bg").includes(query))
   .sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
}
export function verifiedReleaseNotes(items:ReleaseNote[]):ReleaseNote[]{
 return items.filter(r=>r.status==="deployed" && !!r.date
   && /^https:\/\/github\.com\/[^/]+\/[^/]+\/(actions\/runs\/\d+|releases\/tag\/[^/]+|commit\/[a-f0-9]{7,40})$/.test(r.deploymentUrl))
   .sort((a,b)=>b.date.localeCompare(a.date));
}
