/** IndexedDB schema v1; native implementation avoids a new lockfile dependency.
 * Cache only records authorised for the current user; wipe on logout/account switch. */
export type OfflineStore = "prices" | "recipes" | "menus" | "groceries" | "meta";
export type OfflineRecord = { id:string; userId:string; version:number; expiresAt:number; payload:unknown };
const DB_NAME="koshiyam-offline-v1";
const STORES:OfflineStore[]=["prices","recipes","menus","groceries","meta"];
export function openOfflineDb(): Promise<IDBDatabase> {
 if(typeof indexedDB==="undefined") return Promise.reject(Error("IndexedDB unavailable"));
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{
   const db=req.result;
   for(const store of STORES) if(!db.objectStoreNames.contains(store)){
    const s=db.createObjectStore(store,{keyPath:"id"});
    s.createIndex("userId","userId");
    s.createIndex("expiresAt","expiresAt");
   }
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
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
 try{for(const name of STORES) await new Promise<void>((resolve,reject)=>{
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

/** Purge all personal cached data in a single IndexedDB transaction on logout. */
export async function purgeOfflineCache():Promise<void>{
 const db=await openOfflineDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORES,"readwrite");
  for(const name of STORES)tx.objectStore(name).clear();
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
}
