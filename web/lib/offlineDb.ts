/** IndexedDB schema v2; native implementation avoids a new lockfile dependency.
 * Cache only records authorised for the current user; wipe on logout/account switch.
 * v2 adds `outbox`: grocery ticks made without a connection, sent when the app is next online. */
import type { CheckChange } from "@/lib/shoppingSync";
export type OfflineStore = "prices" | "recipes" | "menus" | "groceries" | "meta";
export type OfflineRecord = { id:string; userId:string; version:number; expiresAt:number; payload:unknown };
export type OutboxRecord = CheckChange & { userId:string };
export const OFFLINE_DB_NAME="koshiyam-offline-v1";
export const OFFLINE_DB_VERSION=2;
const OUTBOX="outbox";
const STORES:OfflineStore[]=["prices","recipes","menus","groceries","meta"];
const ALL_STORES:string[]=[...STORES,OUTBOX];
export function openOfflineDb(): Promise<IDBDatabase> {
 if(typeof indexedDB==="undefined") return Promise.reject(Error("IndexedDB unavailable"));
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(OFFLINE_DB_NAME,OFFLINE_DB_VERSION);
  req.onupgradeneeded=()=>{
   const db=req.result;
   for(const store of ALL_STORES) if(!db.objectStoreNames.contains(store)){
    const s=db.createObjectStore(store,{keyPath:"id"});
    s.createIndex("userId","userId");
    if(store!==OUTBOX)s.createIndex("expiresAt","expiresAt");
   }
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(Error("IndexedDB upgrade blocked by another tab"));
 });
}
export async function putOffline(store:OfflineStore, record:OfflineRecord):Promise<void>{
 const db=await openOfflineDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(store,"readwrite");
  tx.objectStore(store).put(record);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}
export async function readOffline(store:OfflineStore,id:string,userId:string):Promise<OfflineRecord|null>{
 const db=await openOfflineDb();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(store,"readonly");
  const r=tx.objectStore(store).get(id);
  r.onsuccess=()=>{const rec=r.result as OfflineRecord|undefined;
   resolve(rec?.userId===userId && rec.expiresAt>Date.now()?rec:null);};
  r.onerror=()=>reject(r.error);
 });}finally{db.close();}
}
export async function clearOfflineUser(userId:string):Promise<void>{
 const db=await openOfflineDb();
 try{for(const name of ALL_STORES) await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(name,"readwrite");
  const index=tx.objectStore(name).index("userId");
  const cursor=index.openKeyCursor(IDBKeyRange.only(userId));
  cursor.onsuccess=()=>{const c=cursor.result;if(c){tx.objectStore(name).delete(c.primaryKey);c.continue();}};
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}
/** Sync requires an authenticated foreground tab; never persist tokens in IndexedDB. */
export async function refreshOfflineCache(userId:string,fetchPage:(store:OfflineStore)=>Promise<OfflineRecord[]>){
 for(const store of STORES.filter(s=>s!=="meta")){
  const records=await fetchPage(store);
  for(const record of records) {
   if(record.userId!==userId)throw Error("Cross-account cache response rejected");
   await putOffline(store,record);
  }
 }
}

/** Purge all personal cached data, unsent ticks included, in a single IndexedDB transaction on logout. */
export async function purgeOfflineCache():Promise<void>{
 const db=await openOfflineDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(ALL_STORES,"readwrite");
  for(const name of ALL_STORES)tx.objectStore(name).clear();
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}

/** Record a tick locally. In the same transaction the cached list is updated, so the offline page agrees. */
export async function queueCheck(change:OutboxRecord):Promise<void>{
 const db=await openOfflineDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction([OUTBOX,"groceries"],"readwrite");
  tx.objectStore(OUTBOX).put(change);
  const groceries=tx.objectStore("groceries");
  const read=groceries.get(change.menuId);
  read.onsuccess=()=>{
   const rec=read.result as OfflineRecord|undefined;
   if(!rec||rec.userId!==change.userId||!Array.isArray(rec.payload))return;
   const payload=(rec.payload as {id?:string;checked?:boolean}[]).map(item=>
    item?.id===change.id?{...item,checked:change.checked}:item);
   groceries.put({...rec,payload});
  };
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
export async function pendingChecks(userId:string):Promise<OutboxRecord[]>{
 const db=await openOfflineDb();
 try{return await new Promise((resolve,reject)=>{
  const req=db.transaction(OUTBOX,"readonly").objectStore(OUTBOX).index("userId").getAll(IDBKeyRange.only(userId));
  req.onsuccess=()=>resolve((req.result as OutboxRecord[]).sort((a,b)=>a.at-b.at));
  req.onerror=()=>reject(req.error);
 });}finally{db.close();}
}
/** Remove acknowledged ticks; a record changed again since it was sent (different `at`) stays queued. */
export async function settleChecks(sent:readonly Pick<OutboxRecord,"id"|"at">[]):Promise<void>{
 if(!sent.length)return;
 const db=await openOfflineDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(OUTBOX,"readwrite");
  const store=tx.objectStore(OUTBOX);
  for(const s of sent){
   const read=store.get(s.id);
   read.onsuccess=()=>{if((read.result as OutboxRecord|undefined)?.at===s.at)store.delete(s.id);};
  }
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}
