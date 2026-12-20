"use client";
import type {FormEvent} from "react";
import {purgeOfflineCache} from "@/lib/offlineDb";
import {flushChecks} from "@/lib/shoppingClient";
/** Send unsent grocery ticks, then clear stored menus, before submitting the existing server-side sign-out form.
 * Every sign-out button uses this one, so no path leaves a readable offline menu on a shared device. */
export default function OfflineSignOut({userId,className="btn secondary",label="Изход"}:{userId?:string;className?:string;label?:string}){
 async function signOut(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=event.currentTarget;
  try{
   // Best effort and bounded: sign-out must never wait on a slow network.
   if(userId&&navigator.onLine)await Promise.race([flushChecks(userId),new Promise(resolve=>setTimeout(resolve,2500))]);
  }catch{console.warn("Offline changes could not be synced before sign-out");}
  try{await purgeOfflineCache();}catch{
   console.warn("Offline storage could not be cleared locally");
  }
  form.submit();
 }
 return <form action="/app/sign-out" method="post" onSubmit={signOut}>
  <button className={className} type="submit">{label}</button>
 </form>;
}
