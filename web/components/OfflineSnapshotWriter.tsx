"use client";
import {useEffect} from "react";
import {saveSnapshot} from "@/lib/shoppingClient";
import type {ListItem} from "@/lib/ingredientList";
type Snapshot={id:string;start_date:string;days:number;plan:unknown;safety_check_passed:boolean};
export default function OfflineSnapshotWriter({userId,menu,groceries}:{userId:string;menu:Snapshot;groceries:ListItem[]}){
 useEffect(()=>{
  if(menu.id.length>80 || !menu.safety_check_passed)return;
  // Unsent grocery ticks stay on top of the server list (saveSnapshot), so opening a menu never undoes them.
  void saveSnapshot(userId,menu,groceries).catch(()=>{ /* private mode/quota may disable offline storage */ });
 },[menu,userId,groceries]);
 return <p className="note no-print" data-testid="offline-info">Менюто и покупките се пазят криптирани на това устройство, за да ги виждаш и без интернет. „Изход“ ги изтрива заедно с ключа.</p>;
}
