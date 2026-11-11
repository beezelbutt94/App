"use client";
import {useEffect} from "react";
import {putOffline} from "@/lib/offlineDb";
type Snapshot={id:string;start_date:string;days:number;plan:unknown;budget_eur:number;
 total_cost_eur:number|null;price_data_stale:boolean;safety_check_passed:boolean};
type Item={id:string;display_name:string;quantity_needed:number;unit:string;checked:boolean;packs:number;cost_eur:number;price_source:string};
export default function OfflineSnapshotWriter({userId,menu,groceries}:{userId:string;menu:Snapshot;groceries:Item[]}){
 useEffect(()=>{
  if(menu.id.length>80 || !menu.safety_check_passed)return;
  const expiry=Date.now()+30*86400000;
  const current={id:"current",userId,version:1,expiresAt:expiry,payload:{menuId:menu.id}};
  void (async()=>{
   await putOffline("menus",{id:menu.id,userId,version:1,expiresAt:expiry,payload:menu});
   await putOffline("groceries",{id:menu.id,userId,version:1,expiresAt:expiry,payload:groceries});
   await putOffline("meta",current);
  })().catch(()=>{ /* private mode/quota may disable offline storage */ });
 },[menu,userId,groceries]);
 return <p className="note no-print" data-testid="offline-info">При успешно локално запазване менюто и покупките могат да се преглеждат без интернет. На споделено устройство използвай „Изход“.</p>;
}
