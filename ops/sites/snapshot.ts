export type VerifiedOutcome = "not_run" | "pass" | "fail" | "blocked";
export type TestRecord = {
  id:string;name:string;profile:string;expected:string;
  actual:string;proof:string;next:string;result:VerifiedOutcome;
};
export type JournalRecord = {
  id:string;date:string;kind:string;title:string;
  status:"tentative";link:string;sha:string;next:string;
};
const safeText=(value:unknown,max:number):string=>typeof value==="string"?value.slice(0,max):"";
const allowedOutcomes=new Set<VerifiedOutcome>(["not_run","pass","fail","blocked"]);
const allowedJournalKinds=new Set(["PR","APK","CI","Тест","Миграция","Източник","Поддръжка"]);
const isSafeUrl=(text:string):boolean=>{try{return new URL(text).protocol==="https:";}catch{return false;}};

/** Trusted scenarios define IDs, names, profiles and expected outcomes.
 * Imported QA results never assert that a test passed without evidence. */
export function sanitizeTestRecords<T extends TestRecord>(baseline: readonly T[], imported:unknown):T[]{
  const byId=new Map<string,Record<string,unknown>>();
  if(Array.isArray(imported)){
    for(const candidate of imported){
      if(!candidate||typeof candidate!=="object"||Array.isArray(candidate))continue;
      const rec=candidate as Record<string,unknown>;
      if(typeof rec.id==="string")byId.set(rec.id,rec);
    }
  }
  return baseline.map(t=>{
    const item=byId.get(t.id);
    if(!item)return {...t};
    const actual=safeText(item.actual,3500);
    const proof=safeText(item.proof,800);
    const next=safeText(item.next,900)||t.next;
    let result:VerifiedOutcome=typeof item.result==="string"&&allowedOutcomes.has(item.result as VerifiedOutcome)
      ?item.result as VerifiedOutcome:"not_run";
    if((result==="pass"||result==="fail")&&(!proof.trim()||(result==="pass"&&!actual.trim())))result="not_run";
    return {...t,actual,proof,next,result};
  });
}
/** Journal is locally authored, not a verified source of truth. */
export function sanitizeJournal(imported:unknown):JournalRecord[]{
  if(!Array.isArray(imported))return [];
  const records:JournalRecord[]=[];
  for(const value of imported.slice(0,250)){
    if(!value||typeof value!=="object"||Array.isArray(value))continue;
    const item=value as Record<string,unknown>;
    if(typeof item.id!=="string"||typeof item.title!=="string"||typeof item.next!=="string"||!item.title.trim()||!item.next.trim())continue;
    const rawLink=safeText(item.link,800).trim();
    const rawDate=safeText(item.date,45);
    records.push({
      id:item.id.slice(0,60),
      date:rawDate&&!Number.isNaN(Date.parse(rawDate))?new Date(rawDate).toISOString():new Date().toISOString(),
      kind:typeof item.kind==="string"&&allowedJournalKinds.has(item.kind)?item.kind:"Тест",
      title:item.title.slice(0,160),
      next:item.next.slice(0,600),
      status:"tentative",
      link:isSafeUrl(rawLink)?rawLink:"",
      sha:safeText(item.sha,100),
    });
    if(records.length>=200)break;
  }
  return records;
}
