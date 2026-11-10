"use client";
import type {FormEvent} from "react";
/** Remove locally cached personal shopping data before ending the browser session. */
export default function OfflineSignOut(){
 async function signOut(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=event.currentTarget;
  if(typeof indexedDB!=="undefined"){
   try{await Promise.race([
    new Promise<void>(resolve=>{
     const r=indexedDB.deleteDatabase("koshiyam-offline-v1");
     r.onsuccess=()=>resolve();r.onerror=()=>resolve();r.onblocked=()=>resolve();
    }),
    new Promise<void>(resolve=>setTimeout(resolve,1200)),
   ]);}catch{/* Always allow sign out */}
  }
  form.submit();
 }
 return <form action="/app/sign-out" method="post" onSubmit={signOut}><button className="btn secondary" type="submit">Изход</button></form>;
}
