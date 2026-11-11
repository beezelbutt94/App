"use client";
import {useEffect} from "react";
import {clearOfflineUser,openOfflineDb} from "@/lib/offlineDb";
import {flushChecks,saveSnapshot,SNAPSHOT_MIN_INTERVAL_MS} from "@/lib/shoppingClient";
type Snapshot={menu:null|{id:string;status:string;safety_check_passed:boolean};groceries:{id:string;checked:boolean}[];stores?:Record<string,string>};
/** Best-effort sync in an authenticated foreground PWA tab: first send grocery ticks made offline, then refresh
 * the local snapshot. Safari does not guarantee Background Sync; reconnect/focus provide portable triggers. */
export default function OfflineSync({userId}:{userId:string}){
 useEffect(()=>{
  let active=true,inflight=false,lastPull=0;
  async function refresh(){
   if(!active||inflight||!navigator.onLine)return;
   inflight=true;
   try{
    const flushed=await flushChecks(userId);
    if(flushed.signedOut)return;
    // The snapshot carries the whole plan: pull it at most every few minutes unless ticks were just sent.
    if(!flushed.sent&&Date.now()-lastPull<SNAPSHOT_MIN_INTERVAL_MS)return;
    const r=await fetch("/app/api/offline-snapshot",{credentials:"same-origin",cache:"no-store"});
    if(!r.ok)return;
    const {menu,groceries,stores}=await r.json() as Snapshot;
    lastPull=Date.now();
    if(!menu||menu.status!=="ready"||!menu.safety_check_passed||!Array.isArray(groceries))return;
    // Clear another account's records before switching the active local snapshot.
    const raw=await openOfflineDb();
    const other=await new Promise<{userId?:string}|undefined>(resolve=>{
     const req=raw.transaction("meta","readonly").objectStore("meta").get("current");
     req.onsuccess=()=>resolve(req.result as {userId?:string}|undefined);
     req.onerror=()=>resolve(undefined);
    });
    raw.close();
    if(other?.userId&&other.userId!==userId)await clearOfflineUser(other.userId);
    await saveSnapshot(userId,menu,groceries,stores??{});
   }catch{/* Offline, quota and private-mode failures are recoverable. */}finally{inflight=false}
  }
  function onVisibility(){if(document.visibilityState==="visible")void refresh()}
  void refresh();
  window.addEventListener("online",refresh);
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",onVisibility);
  return()=>{active=false;window.removeEventListener("online",refresh);window.removeEventListener("focus",refresh);
   document.removeEventListener("visibilitychange",onVisibility);};
 },[userId]);
 return null;
}
