"use client";
import {useEffect} from "react";
import {putOffline,readOffline,clearOfflineUser} from "@/lib/offlineDb";
/** Best-effort background refresh in an authenticated foreground PWA tab.
 * Safari does not guarantee Background Sync; reconnect/focus provide portable triggers. */
export default function OfflineSync({userId}:{userId:string}){
 useEffect(()=>{
  let active=true,inflight=false;
  async function refresh(){
   if(!active||inflight||!navigator.onLine)return;
   inflight=true;
   try{
    const r=await fetch("/app/api/offline-snapshot",{credentials:"same-origin",cache:"no-store"});
    if(!r.ok)return;
    const {menu,groceries}=await r.json() as {menu:null|{id:string;status:string;safety_check_passed:boolean};groceries:unknown[]};
    if(!menu||menu.status!=="ready"||!menu.safety_check_passed||!Array.isArray(groceries))return;
    // Clear another account's records before switching the active local snapshot.
    const previous=await readOffline("meta","current",userId);
    if(!previous){
      const db=await import("@/lib/offlineDb");
      const raw=await db.openOfflineDb();
      const other=await new Promise<{userId?:string}|undefined>(resolve=>{
       const t=raw.transaction("meta","readonly");const req=t.objectStore("meta").get("current");
       req.onsuccess=()=>resolve(req.result as {userId?:string}|undefined);
       req.onerror=()=>resolve(undefined);
      });
      raw.close();
      if(other?.userId&&other.userId!==userId)await clearOfflineUser(other.userId);
    }
    const expiresAt=Date.now()+30*86400000;
    await putOffline("menus",{id:menu.id,userId,version:1,expiresAt,payload:menu});
    await putOffline("groceries",{id:menu.id,userId,version:1,expiresAt,payload:groceries});
    await putOffline("meta",{id:"current",userId,version:1,expiresAt,payload:{menuId:menu.id}});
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
