/** IndexedDB schema v4; account/session leases prevent delayed writes after logout.
 * Cache only records authorised for the current user; wipe on logout/account switch.
 * v2 added `outbox`: grocery ticks made without a connection, sent when the app is next online.
 * v3 encrypts every menu, grocery list and pointer record with a per-account key (offlineCrypto.ts) and drops
 * older snapshots. The outbox holds identifiers, a timestamp and a checked flag.
 * v4 keeps valid unsent v2/v3 checks for the first matching account and discards unbound snapshots. */
import type { CheckChange } from "@/lib/shoppingSync";
import { generateOfflineKey, open, recordContext, seal, type Sealed } from "@/lib/offlineCrypto";
export type OfflineStore = "prices" | "recipes" | "menus" | "groceries" | "meta";
export type OfflineRecord = { id:string; userId:string; version:number; expiresAt:number; payload:unknown };
type StoredRecord = { id:string; userId:string; version:number; expiresAt:number; enc:Sealed; generation:string };
export type OfflineLease = { userId:string; sessionId:string; sessionKey:string; generation:string };
type Lifecycle = {userId:typeof LIFECYCLE;active:OfflineLease|null;revoked:string[];revision?:string;walletRevision?:string};
export type OutboxRecord = CheckChange & { userId:string; generation?:string };
export const OFFLINE_DB_NAME="koshiyam-offline-v1";
export const OFFLINE_DB_VERSION=4;
const OUTBOX="outbox";
const KEYS="keys";
export const LIFECYCLE="__offline_lifecycle__";
const STORES:OfflineStore[]=["prices","recipes","menus","groceries","meta"];
const ALL_STORES:string[]=[...STORES,OUTBOX,KEYS];
const LEGACY_CHECK="unclaimed";
const uuid=(id:unknown)=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

/** During upgrade keep only the original check fields, never legacy payloads.
 * No random lease generation can match LEGACY_CHECK. On first activation, bind
 * only the signed-in account's checks atomically with the lease. The server
 * still verifies expectedUser and access to each item when the queue is sent. */
function migrateChecks(store:IDBObjectStore, lease?:OfflineLease) {
 const request=store.openCursor();
 request.onsuccess=()=>{
  const cursor=request.result;
  if(!cursor)return;
  const {id,menuId,userId,checked,at,generation}=cursor.value as OutboxRecord;
  const eligible=lease ? generation===LEGACY_CHECK&&userId===lease.userId : generation===undefined;
  if(eligible&&uuid(id)&&uuid(menuId)&&uuid(userId)&&typeof checked==="boolean"&&
     Number.isSafeInteger(at)&&at>=0&&Number.isFinite(new Date(at).getTime())){
   cursor.update({id,menuId,userId,checked,at,generation:lease?.generation??LEGACY_CHECK} satisfies OutboxRecord);
  }else cursor.delete();
  cursor.continue();
 };
}

function notifyLifecycle(){if(typeof BroadcastChannel!=="undefined"){
 const channel=new BroadcastChannel("koshiyam-offline-lifecycle");channel.postMessage("changed");channel.close();
}}
export function openOfflineDb(): Promise<IDBDatabase> {
 if(typeof indexedDB==="undefined") return Promise.reject(Error("IndexedDB unavailable"));
 return new Promise((resolve,reject)=>{
  let blocked=false;
  const req=indexedDB.open(OFFLINE_DB_NAME,OFFLINE_DB_VERSION);
  req.onupgradeneeded=event=>{
   const db=req.result;
   for(const store of ALL_STORES) if(!db.objectStoreNames.contains(store)){
    const s=db.createObjectStore(store,{keyPath:store===KEYS?"userId":"id"});
    s.createIndex("userId","userId");
    if(store!==OUTBOX&&store!==KEYS)s.createIndex("expiresAt","expiresAt");
   }
   if(event.oldVersion>0&&event.oldVersion<4) {
    const upgrade=req.transaction!;
    for(const name of ALL_STORES) {
     const store=upgrade.objectStore(name);
     if(name===OUTBOX&&event.oldVersion>=2)migrateChecks(store);
     else store.clear();
    }
   }
  };
  req.onsuccess=()=>{if(blocked){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>{blocked=true;reject(Error("IndexedDB upgrade blocked by another tab"));};
 });
}
const done=(tx:IDBTransaction)=>new Promise<void>((resolve,reject)=>{
 tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error??Error("Offline transaction failed"));tx.onabort=()=>reject(tx.error??Error("Offline session changed"));});
const result=<T>(request:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});

const matches=(state:Lifecycle|undefined,lease:OfflineLease)=>state?.active?.userId===lease.userId&&
 state.active.sessionId===lease.sessionId&&state.active.generation===lease.generation;
const sessionKey=async(id:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(id))))
 .map(byte=>byte.toString(16).padStart(2,"0")).join("");

/** Called once for a mounted, authenticated foreground session, before network/snapshot work. */
export async function activateOfflineUser(userId:string,sessionId:string,expectedRevision?:string|null):Promise<OfflineLease>{
 if(!userId||!sessionId)throw Error("Offline session unavailable");
 const hashed=await sessionKey(sessionId);
 const db=await openOfflineDb();
 try{
  const tx=db.transaction(ALL_STORES,"readwrite"),complete=done(tx),keys=tx.objectStore(KEYS);
  const state=await result(keys.get(LIFECYCLE)) as Lifecycle|undefined;
  if(state?.revoked.includes(hashed)){await complete;throw Error("Offline session ended");}
  if(state?.active?.userId===userId&&state.active.sessionId===sessionId){await complete;return state.active;}
  if(expectedRevision!==undefined && expectedRevision!==(state?.revision??null)){
   await complete;throw Error("Offline session changed");
  }
  const revoked=[...(state?.revoked??[])];
  if(state?.active&&!revoked.includes(state.active.sessionKey))revoked.push(state.active.sessionKey);
  const lease={userId,sessionId,sessionKey:hashed,generation:crypto.randomUUID()};
  for(const name of ALL_STORES){
   const store=tx.objectStore(name);
   if(name===OUTBOX&&!state)migrateChecks(store,lease);
   else store.clear();
  }
  keys.put({userId:LIFECYCLE,active:lease,revision:lease.generation,revoked} satisfies Lifecycle);
  await complete;notifyLifecycle();return lease;
 }finally{db.close();}
}

export async function offlineBootstrapState(){
 const db=await openOfflineDb();
 try{
  const state=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(LIFECYCLE)) as Lifecycle|undefined;
  return {active:state?.active??null,revision:state?.revision??null};
 }finally{db.close();}
}

export async function currentOfflineLease(userId?:string):Promise<OfflineLease|null>{
 const db=await openOfflineDb();
 try{const state=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(LIFECYCLE)) as Lifecycle|undefined;
  return state?.active&&(userId===undefined||state.active.userId===userId)?state.active:null;
 }finally{db.close();}
}

/** A rejected request may complete after the next login. Only invalidate its original generation.
 * Losing access to a menu also rotates the generation, but need not end the whole session. */
export async function invalidateOfflineLease(lease:OfflineLease,endSession=true):Promise<void>{
 const db=await openOfflineDb();
 try{
  const tx=db.transaction(ALL_STORES,"readwrite"),complete=done(tx),keys=tx.objectStore(KEYS);
  const state=await result(keys.get(LIFECYCLE)) as Lifecycle|undefined;
  if(!state||!matches(state,lease)){await complete;return;}
  const revision=crypto.randomUUID();
  if(!endSession) {
   // RLS can withdraw a menu without withdrawing an independently opted-in wallet.
   const wallet=await result(tx.objectStore("meta").get("wallet")) as StoredRecord|undefined;
   for(const name of ALL_STORES)if(name!==KEYS)tx.objectStore(name).clear();
   if(wallet?.generation===lease.generation && wallet.expiresAt>Date.now())
    tx.objectStore("meta").put({...wallet,generation:revision});
   keys.put({...state,revision,active:{...lease,generation:revision}} satisfies Lifecycle);
  }else{
   const revoked=[...new Set([...state.revoked,lease.sessionKey])];
   for(const name of ALL_STORES)tx.objectStore(name).clear();
   keys.put({userId:LIFECYCLE,active:null,revision,revoked} satisfies Lifecycle);
  }
  await complete;
  notifyLifecycle();
 }finally{db.close();}
}

/** The lease check and mutation share one transaction with logout/account activation. */
async function checkedWrite(db:IDBDatabase,stores:string[],lease:OfflineLease,write:(tx:IDBTransaction)=>void):Promise<void>{
 const tx=db.transaction([...new Set([KEYS,...stores])],"readwrite"),complete=done(tx);
 const check=tx.objectStore(KEYS).get(LIFECYCLE);
 check.onsuccess=()=>{if(!matches(check.result as Lifecycle|undefined,lease)){tx.abort();return;}write(tx);};
 await complete;
}

/** Async cryptography runs outside transactions; key creation still checks the captured lease. */
async function userKey(db:IDBDatabase,lease:OfflineLease,create:boolean):Promise<CryptoKey|null>{
 const userId=lease.userId;
 const existing=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(userId)) as {key?:CryptoKey}|undefined;
 if(existing?.key)return existing.key;
 if(!create)return null;
 const fresh=await generateOfflineKey();
 let key=fresh;
 await checkedWrite(db,[KEYS],lease,tx=>{
  const store=tx.objectStore(KEYS),again=store.get(userId);
  again.onsuccess=()=>{const row=again.result as {key?:CryptoKey}|undefined;
   if(row?.key)key=row.key;else store.put({userId,key:fresh,createdAt:Date.now()});};
 });
 return key;
}
async function sealRecord(db:IDBDatabase,store:OfflineStore,record:OfflineRecord,lease:OfflineLease):Promise<StoredRecord>{
 if(record.userId!==lease.userId)throw Error("Cross-account cache write rejected");
 const key=(await userKey(db,lease,true))!;
 const enc=await seal(key,recordContext(store,record.id,record.userId),record.payload);
 return {id:record.id,userId:record.userId,version:record.version,expiresAt:record.expiresAt,enc,generation:lease.generation};
}
async function openRecord(db:IDBDatabase,store:OfflineStore,stored:StoredRecord|undefined,userId:string):Promise<OfflineRecord|null>{
 if(!stored||stored.userId!==userId||stored.expiresAt<=Date.now()||!stored.enc)return null;
 const state=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(LIFECYCLE)) as Lifecycle|undefined;
 if(!state?.active||state.active.userId!==userId||stored.generation!==state.active.generation)return null;
 const key=await userKey(db,state.active,false);
 if(!key)return null;
 try{
  const payload=await open(key,recordContext(store,stored.id,userId),stored.enc);
  const latest=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(LIFECYCLE)) as Lifecycle|undefined;
  if(!matches(latest,state.active))return null;
  return {id:stored.id,userId,version:stored.version,expiresAt:stored.expiresAt,payload};
 }catch{return null;} // tampered, copied from another record, or sealed with a key that is gone
}
export async function putOffline(store:OfflineStore, record:OfflineRecord,lease:OfflineLease):Promise<void>{
 const db=await openOfflineDb();
 try{
  const stored=await sealRecord(db,store,record,lease);
  await checkedWrite(db,[store],lease,tx=>{tx.objectStore(store).put(stored);});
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
 const lease=await currentOfflineLease(userId);
 if(lease)await invalidateOfflineLease(lease);
}
/** Sync requires an authenticated foreground tab; never persist tokens in IndexedDB. */
export async function refreshOfflineCache(lease:OfflineLease,fetchPage:(store:OfflineStore)=>Promise<OfflineRecord[]>){
 const userId=lease.userId;
 for(const store of STORES.filter(s=>s!=="meta")){
  const records=await fetchPage(store);
  for(const record of records) {
   if(record.userId!==userId)throw Error("Cross-account cache response rejected");
   await putOffline(store,record,lease);
  }
 }
}

/** Purge all personal cached data, unsent ticks and encryption keys in a single IndexedDB transaction on logout. */
export async function purgeOfflineCache(sessionId?:string):Promise<void>{
 const hashed=sessionId?await sessionKey(sessionId):undefined;
 const db=await openOfflineDb();
 try{
  const tx=db.transaction(ALL_STORES,"readwrite"),complete=done(tx),keys=tx.objectStore(KEYS);
  const state=await result(keys.get(LIFECYCLE)) as Lifecycle|undefined;
  const revoked=[...new Set([...(state?.revoked??[]),state?.active?.sessionKey,hashed].filter((id):id is string=>!!id))];
  for(const name of ALL_STORES)tx.objectStore(name).clear();
  keys.put({userId:LIFECYCLE,active:null,revision:crypto.randomUUID(),revoked} satisfies Lifecycle);
  await complete;
  notifyLifecycle();
 }finally{db.close();}
}

/** Record a tick locally and update the cached list to match, so the offline page agrees with the queue. */
export async function queueCheck(change:OutboxRecord):Promise<void>{
 const lease=await currentOfflineLease(change.userId);
 if(!lease)throw Error("Offline session unavailable");
 const db=await openOfflineDb();
 try{
  // Decrypting and re-encrypting cannot happen inside an IndexedDB transaction (it would close while waiting),
  // so the updated list is prepared first and written together with the queued tick.
  for (;;) {
   const stored=await result(db.transaction("groceries","readonly").objectStore("groceries").get(change.menuId)) as StoredRecord|undefined;
   const current=await openRecord(db,"groceries",stored,change.userId);
   const updated=current&&Array.isArray(current.payload)
    ? await sealRecord(db,"groceries",{...current,payload:(current.payload as {id?:string;checked?:boolean}[]).map(item=>
       item?.id===change.id?{...item,checked:change.checked}:item)},lease)
    : null;
   let changed=false;
   await checkedWrite(db,[OUTBOX,"groceries"],lease,tx=>{
    const groceries=tx.objectStore("groceries"), read=groceries.get(change.menuId);
    read.onsuccess=()=>{
     if(read.result?.enc?.iv.toString()!==stored?.enc.iv.toString()){changed=true;return;}
     const outbox=tx.objectStore(OUTBOX), prior=outbox.get(change.id);
     prior.onsuccess=()=>outbox.put({...change,at:Math.max(change.at,(prior.result?.at??0)+1),generation:lease.generation});
     if(updated)groceries.put(updated);
    };
   });
   if(!changed)break;
  }
 }finally{db.close();}
}
export async function pendingChecks(userId:string):Promise<OutboxRecord[]>{
 const lease=await currentOfflineLease(userId);if(!lease)return [];
 const db=await openOfflineDb();
 try{
  const rows=await result(db.transaction(OUTBOX,"readonly").objectStore(OUTBOX).index("userId").getAll(IDBKeyRange.only(userId))) as OutboxRecord[];
  return rows.filter(row=>row.generation===lease.generation).sort((a,b)=>a.at-b.at);
 }finally{db.close();}
}
/** Remove acknowledged ticks; a record changed again since it was sent (different `at`) stays queued. */
export async function settleChecks(sent:readonly Pick<OutboxRecord,"id"|"at"|"generation">[]):Promise<void>{
 if(!sent.length)return;
 const db=await openOfflineDb();
 try{
  const tx=db.transaction(OUTBOX,"readwrite");
  const store=tx.objectStore(OUTBOX);
  for(const s of sent){
   const read=store.get(s.id);
   read.onsuccess=()=>{const row=read.result as OutboxRecord|undefined;if(row?.at===s.at&&row.generation===s.generation)store.delete(s.id);};
  }
  await done(tx);
 }finally{db.close();}
}

/** Capture the wallet revision before a fetch; an intervening removal also advances the revision. */
export async function walletRevision(lease:OfflineLease):Promise<string|null>{
 const db=await openOfflineDb();
 try {
  const state=await result(db.transaction(KEYS,"readonly").objectStore(KEYS).get(LIFECYCLE)) as Lifecycle|undefined;
  if(!matches(state,lease))throw Error("Offline session changed");
  return state?.walletRevision??null;
 }finally{db.close();}
}

export async function updateWallet(lease:OfflineLease,expected:string|null,payload:unknown[]|null){
 const db=await openOfflineDb();
 try {
  const record=payload?await sealRecord(db,"meta",{
    id:"wallet",userId:lease.userId,version:1,expiresAt:Date.now()+86400000,payload,
  },lease):null;
  const revision=crypto.randomUUID();
  await checkedWrite(db,["meta"],lease,tx=>{
   const keys=tx.objectStore(KEYS), read=keys.get(LIFECYCLE);
   read.onsuccess=()=>{
    const state=read.result as Lifecycle;
    if((state.walletRevision??null)!==expected){tx.abort();return;}
    keys.put({...state,walletRevision:revision});
    if(record)tx.objectStore("meta").put({...record,walletRevision:revision});
    else tx.objectStore("meta").delete("wallet");
   };
  });
  notifyLifecycle();
 }finally{db.close();}
}
