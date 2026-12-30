export type Article = {
  slug:string; title:string; summary:string; body:string; category:string;
  publishedAt:string; status:"draft"|"review"|"published"; sources:string[];
};
export type ReleaseChannel = "web"|"api"|"android";
export type ReleaseNote = {
  id:string; title:string; kind:"feature"|"fix"|"improvement"|"known-issue"; description?:string;
  status:"planned"|"deployed";
  /** The one place the release reached. A change that went live in two places is two records. */
  channel:ReleaseChannel;
  /** What is live there: the commit for the website and the service, the version name for the Android app. */
  version:string;
  /** The public address that serves it. A preview address is not a release. */
  liveUrl:string;
  /** When it went live, as an ISO date and time. */
  deployedAt:string;
  /** A record of the deployment itself that a reviewer can open. A commit, pull request, release tag or CI run is not one. */
  evidenceUrl:string;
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
/** The public address of each channel. The Android app is handed out from the website. */
const LIVE:Record<ReleaseChannel,string>={web:"https://koshiyam.app",api:"https://api.koshiyam.app",android:"https://koshiyam.app"};
const VERSION:Record<ReleaseChannel,RegExp>={web:/^[a-f0-9]{7,40}$/,api:/^[a-f0-9]{7,40}$/,android:/^\d+(\.\d+){1,3}$/};
/** A commit, pull request, release tag or CI run shows what was built, not that it went live. */
const BUILD_ONLY=/^https:\/\/github\.com\/[^/]+\/[^/]+\/(commits?|pull|releases|actions|tree|compare)(\/|$)/;
const origin=(v:unknown):string|null=>{
 if(typeof v!=="string") return null;
 try{ const u=new URL(v); return u.protocol==="https:"&&!u.username&&!u.password?u.origin:null; }catch{ return null; }
};
/**
 * The notes that may be shown as released: marked deployed, on a known channel, with the version that is live there,
 * the channel's own public address, the time it went live (not in the future) and a record of the deployment.
 * Newest first. Anything else is left out, so a merge, a build or a preview is never shown as a release.
 */
export function verifiedReleaseNotes(items:ReleaseNote[], now:number=Date.now()):ReleaseNote[]{
 return items.filter(r=>r.status==="deployed" && Object.hasOwn(LIVE,r.channel)
   && typeof r.version==="string" && VERSION[r.channel].test(r.version)
   && origin(r.liveUrl)===LIVE[r.channel]
   && Date.parse(r.deployedAt)<=now
   && origin(r.evidenceUrl)!==null && !BUILD_ONLY.test(r.evidenceUrl))
   .sort((a,b)=>Date.parse(b.deployedAt)-Date.parse(a.deployedAt));
}

export type ReleaseDay = { key:string; label:string; notes:ReleaseNote[] };
const DAY_KEY=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Sofia",year:"numeric",month:"2-digit",day:"2-digit"});
const DAY=new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",day:"numeric",month:"long",year:"numeric"});
/** The releases that pass the evidence check, grouped by the Sofia calendar day they went live, newest day and release first. */
export function releaseDays(items:ReleaseNote[], now:number=Date.now()):ReleaseDay[]{
 const days:ReleaseDay[]=[];
 for(const r of verifiedReleaseNotes(items,now)){
  const at=new Date(r.deployedAt), key=DAY_KEY.format(at), last=days[days.length-1];
  if(last&&last.key===key) last.notes.push(r); else days.push({key,label:DAY.format(at),notes:[r]});
 }
 return days;
}
