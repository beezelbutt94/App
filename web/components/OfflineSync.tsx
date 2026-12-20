"use client";
import {useEffect} from "react";
import {clearOfflineUser,keepOfflineOwner} from "@/lib/offlineDb";
import {flushChecks,saveSnapshot,SNAPSHOT_MIN_INTERVAL_MS} from "@/lib/shoppingClient";
type Snapshot={userId:string;menu:null|{id:string;status:string;safety_check_passed:boolean};groceries:{id:string;checked:boolean}[];stores?:Record<string,string>};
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
    if(!active)return;
    if(flushed.signedOut){await clearOfflineUser(userId);return;}
    // The snapshot carries the whole plan: pull it at most every few minutes unless ticks were just sent.
    if(!flushed.sent&&Date.now()-lastPull<SNAPSHOT_MIN_INTERVAL_MS)return;
    const r=await fetch("/app/api/offline-snapshot",{credentials:"same-origin",cache:"no-store"});
    if(!active)return;
    if(r.status===401||r.status===403){await clearOfflineUser(userId);return;}
    if(!r.ok)return;
    const {userId:owner,menu,groceries,stores}=await r.json() as Snapshot;
    if(!active)return;
    if(owner!==userId){await clearOfflineUser(userId);return;}
    await keepOfflineOwner(userId);
    if(!active)return;
    lastPull=Date.now();
    if(!menu||menu.status!=="ready"||!menu.safety_check_passed||!Array.isArray(groceries))return;
    await saveSnapshot(userId,menu,groceries,stores??{});
   }catch{console.warn("Offline snapshot refresh unavailable");}finally{inflight=false}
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
