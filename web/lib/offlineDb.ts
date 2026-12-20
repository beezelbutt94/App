/** IndexedDB schema v3; native implementation avoids a new lockfile dependency.
 * Cache only records authorised for the current user; wipe on logout/account switch.
 * v2 added `outbox`: grocery ticks made without a connection, sent when the app is next online.
 * v3 encrypts every menu, grocery list and pointer record with a per-account key (offlineCrypto.ts) and drops
 * anything an earlier version stored unencrypted. The outbox holds only item ids and a ticked flag. */
import type { CheckChange } from "@/lib/shoppingSync";
import { generateOfflineKey, open, recordContext, seal, type Sealed } from "@/lib/offlineCrypto";
export type OfflineStore = "prices" | "recipes" | "menus" | "groceries" | "meta";
export type OfflineRecord = { id:string; userId:string; version:number; expiresAt:number; payload:unknown };
type StoredRecord = { id:string; userId:string; version:number; expiresAt:number; enc:Sealed };
export type OutboxRecord = CheckChange & { userId:string };
export const OFFLINE_DB_NAME="koshiyam-offline-v1";
export const OFFLINE_DB_VERSION=3;
const OUTBOX="outbox";
const KEYS="keys";
const STORES:OfflineStore[]=["prices","recipes","menus","groceries","meta"];
const ALL_STORES:string[]=[...STORES,OUTBOX,KEYS];
export function openOfflineDb(): Promise<IDBDatabase> {
 if(typeof indexedDB==="undefined") return Promise.reject(Error("IndexedDB unavailable"));
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(OFFLINE_DB_NAME,OFFLINE_DB_VERSION);
  req.onupgradeneeded=event=>{
   const db=req.result;
   for(const store of ALL_STORES) if(!db.objectStoreNames.contains(store)){
    const s=db.createObjectStore(store,{keyPath:store===KEYS?"userId":"id"});
    s.createIndex("userId","userId");
    if(store!==OUTBOX&&store!==KEYS)s.createIndex("expiresAt","expiresAt");
   }
   // Anything written before v3 is plaintext: remove it. The next online visit saves an encrypted snapshot.
   if(event.oldVersion>0&&event.oldVersion<3) for(const store of STORES) req.transaction!.objectStore(store).clear();
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(Error("IndexedDB upgrade blocked by another tab"));
 });
}
const done=(tx:IDBTransaction)=>new Promise<void>((resolve,reject)=>{
 tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
const result=<T>(request:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});

/** This account's key on this device. Created on first use; two tabs racing end up sharing the first one stored. */
async function userKey(db:IDBDatabase,userId:string,create:boolean):Promise<CryptoKey|null>{
 const existing=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(userId)) as {key?:CryptoKey}|undefined;
 if(existing?.key)return existing.key;
 if(!create)return null;
 const fresh=await generateOfflineKey();
 const tx=db.transaction(KEYS,"readwrite");
 const store=tx.objectStore(KEYS);
 let key=fresh;
 const again=store.get(userId);
 again.onsuccess=()=>{
  const row=again.result as {key?:CryptoKey}|undefined;
  if(row?.key)key=row.key; else store.put({userId,key:fresh,createdAt:Date.now()});
 };
 await done(tx);
 return key;
}
async function sealRecord(db:IDBDatabase,store:OfflineStore,record:OfflineRecord):Promise<StoredRecord>{
 const key=(await userKey(db,record.userId,true))!;
 const enc=await seal(key,recordContext(store,record.id,record.userId),record.payload);
 return {id:record.id,userId:record.userId,version:record.version,expiresAt:record.expiresAt,enc};
}
async function openRecord(db:IDBDatabase,store:OfflineStore,stored:StoredRecord|undefined,userId:string):Promise<OfflineRecord|null>{
 if(!stored||stored.userId!==userId||stored.expiresAt<=Date.now()||!stored.enc)return null;
 const key=await userKey(db,userId,false);
 if(!key)return null;
 try{
  const payload=await open(key,recordContext(store,stored.id,userId),stored.enc);
  return {id:stored.id,userId,version:stored.version,expiresAt:stored.expiresAt,payload};
 }catch{return null;} // tampered, copied from another record, or sealed with a key that is gone
}
export async function putOffline(store:OfflineStore, record:OfflineRecord):Promise<void>{
 const db=await openOfflineDb();
 try{
  const stored=await sealRecord(db,store,record);
  const tx=db.transaction(store,"readwrite");
  tx.objectStore(store).put(stored);
  await done(tx);
 }finally{db.close();}
}
export async function readOffline(store:OfflineStore,id:string,userId:string):Promise<OfflineRecord|null>{
 const db=await openOfflineDb();
 try{
  const stored=await result(db.transaction(store,"readonly").objectStore(store).get(id)) as StoredRecord|undefined;
  return await openRecord(db,store,stored,userId);
 }finally{db.close();}
}
/** Removes one account's records and its key, so nothing of it can be decrypted afterwards. */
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

/** Purge all personal cached data, unsent ticks and encryption keys in a single IndexedDB transaction on logout. */
export async function purgeOfflineCache():Promise<void>{
 const db=await openOfflineDb();
 try{
  const tx=db.transaction(ALL_STORES,"readwrite");
  for(const name of ALL_STORES)tx.objectStore(name).clear();
  await done(tx);
 }finally{db.close();}
}

/** Record a tick locally and update the cached list to match, so the offline page agrees with the queue. */
export async function queueCheck(change:OutboxRecord):Promise<void>{
 const db=await openOfflineDb();
 try{
  // Decrypting and re-encrypting cannot happen inside an IndexedDB transaction (it would close while waiting),
  // so the updated list is prepared first and written together with the queued tick.
  const stored=await result(db.transaction("groceries","readonly").objectStore("groceries").get(change.menuId)) as StoredRecord|undefined;
  const current=await openRecord(db,"groceries",stored,change.userId);
  const updated=current&&Array.isArray(current.payload)
   ? await sealRecord(db,"groceries",{...current,payload:(current.payload as {id?:string;checked?:boolean}[]).map(item=>
      item?.id===change.id?{...item,checked:change.checked}:item)})
   : null;
  const tx=db.transaction([OUTBOX,"groceries"],"readwrite");
  tx.objectStore(OUTBOX).put(change);
  if(updated)tx.objectStore("groceries").put(updated);
  await done(tx);
 }finally{db.close();}
}
export async function pendingChecks(userId:string):Promise<OutboxRecord[]>{
 const db=await openOfflineDb();
 try{
  const rows=await result(db.transaction(OUTBOX,"readonly").objectStore(OUTBOX).index("userId").getAll(IDBKeyRange.only(userId))) as OutboxRecord[];
  return rows.sort((a,b)=>a.at-b.at);
 }finally{db.close();}
}
/** Remove acknowledged ticks; a record changed again since it was sent (different `at`) stays queued. */
export async function settleChecks(sent:readonly Pick<OutboxRecord,"id"|"at">[]):Promise<void>{
 if(!sent.length)return;
 const db=await openOfflineDb();
 try{
  const tx=db.transaction(OUTBOX,"readwrite");
  const store=tx.objectStore(OUTBOX);
  for(const s of sent){
   const read=store.get(s.id);
   read.onsuccess=()=>{if((read.result as OutboxRecord|undefined)?.at===s.at)store.delete(s.id);};
  }
  await done(tx);
 }finally{db.close();}
}

/** Remove previous accounts even when the new account has no saved menu. */
export async function keepOfflineOwner(userId: string | null): Promise<void> {
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(ALL_STORES, "readwrite");
    const finished = done(tx);
    for (const name of ALL_STORES) {
      const store = tx.objectStore(name);
      const cursor = store.index("userId").openKeyCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (row.key !== userId) store.delete(row.primaryKey);
        row.continue();
      };
    }
    await finished;
  } finally {
    db.close();
  }
}
