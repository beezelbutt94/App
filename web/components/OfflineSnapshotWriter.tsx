"use client";
import {useEffect} from "react";
import {saveSnapshot} from "@/lib/shoppingClient";
type Snapshot={id:string;start_date:string;days:number;plan:unknown;budget_eur:number;
 total_cost_eur:number|null;price_data_stale:boolean;safety_check_passed:boolean};
type Item={id:string;display_name:string;quantity_needed:number;unit:string;checked:boolean;packs:number;cost_eur:number;price_source:string;category?:string|null};
export default function OfflineSnapshotWriter({userId,menu,groceries}:{userId:string;menu:Snapshot;groceries:Item[]}){
 useEffect(()=>{
  if(menu.id.length>80 || !menu.safety_check_passed)return;
  // Unsent grocery ticks stay on top of the server list (saveSnapshot), so opening a menu never undoes them.
  void saveSnapshot(userId,menu,groceries).catch(()=>{ /* private mode/quota may disable offline storage */ });
 },[menu,userId,groceries]);
 return <p className="note no-print" data-testid="offline-info">При успешно локално запазване менюто и покупките могат да се преглеждат без интернет. На споделено устройство използвай „Изход“.</p>;
}
