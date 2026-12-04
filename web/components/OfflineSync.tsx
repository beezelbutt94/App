"use client";
import {useEffect} from "react";
import {offlineSessionLease} from "@/lib/offlineSession";
import {flushChecks,saveSnapshot,SNAPSHOT_MIN_INTERVAL_MS} from "@/lib/shoppingClient";
type Snapshot={userId:string;menu:null|{id:string;status:string;safety_check_passed:boolean};groceries:{id:string;checked:boolean}[];stores?:Record<string,string>};
/** Best-effort sync in an authenticated foreground PWA tab: first send grocery ticks made offline, then refresh
 * the local snapshot. Safari does not guarantee Background Sync; reconnect/focus provide portable triggers. */
export default function OfflineSync({userId}:{userId:string}){
 useEffect(()=>{
  let active=true,inflight=false,lastPull=0;
  const controller=new AbortController();
  const lease=offlineSessionLease(userId,()=>active).catch(()=>null);
  async function refresh(){
   if(!active||inflight||!navigator.onLine)return;
   inflight=true;
   try{
    const current=await lease;
    if(!active||!current)return;
    const flushed=await flushChecks(userId);
    if(!active||flushed.signedOut)return;
    // The snapshot carries the whole plan: pull it at most every few minutes unless ticks were just sent.
    if(!flushed.sent&&Date.now()-lastPull<SNAPSHOT_MIN_INTERVAL_MS)return;
    const r=await fetch("/app/api/offline-snapshot",{credentials:"same-origin",cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
    if(!active||!r.ok)return;
    const {userId:snapshotUser,menu,groceries,stores}=await r.json() as Snapshot;
    lastPull=Date.now();
    if(!active||snapshotUser!==userId||!menu||menu.status!=="ready"||!menu.safety_check_passed||!Array.isArray(groceries))return;
    await saveSnapshot(current,menu,groceries,stores??{});
   }catch{/* Offline, quota and private-mode failures are recoverable. */}finally{inflight=false}
  }
  function onVisibility(){if(document.visibilityState==="visible")void refresh()}
  void refresh();
  window.addEventListener("online",refresh);
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",onVisibility);
  return()=>{active=false;controller.abort();window.removeEventListener("online",refresh);window.removeEventListener("focus",refresh);
   document.removeEventListener("visibilitychange",onVisibility);};
 },[userId]);
 return null;
}
