"use client";
import type {FormEvent} from "react";
import {purgeOfflineCache} from "@/lib/offlineDb";
/** Clear stored menus before submitting the existing server-side sign-out form. */
export default function OfflineSignOut(){
 async function signOut(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=event.currentTarget;
  try{await purgeOfflineCache();}catch{
   // Denied IndexedDB (private browsing) must not prevent server-side sign-out.
  }
  form.submit();
 }
 return <form action="/app/sign-out" method="post" onSubmit={signOut}>
  <button className="btn secondary" type="submit">Изход</button>
 </form>;
}
