"use client";
import { useEffect } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { keepOfflineOwner } from "@/lib/offlineDb";

export default function PwaRegister(){
 useEffect(() => {
   const db = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
   let active = true;
   let revision = 0;
   async function check(version: number) {
     if (!active || !navigator.onLine || version !== revision) return;
     const { data, error } = await db.auth.getSession();
     if (error) throw error;
     if (active && version === revision) await keepOfflineOwner(data.session?.user.id ?? null);
   }
   function schedule() {
     const version = ++revision;
     setTimeout(() => {
       void check(version).catch(() => console.warn("Offline account check unavailable"));
     }, 0);
   }
   const { data: { subscription } } = db.auth.onAuthStateChange(event => {
     if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") schedule();
   });
   window.addEventListener("pageshow", schedule);
   window.addEventListener("online", schedule);
   return () => {
     active = false;
     subscription.unsubscribe();
     window.removeEventListener("pageshow", schedule);
     window.removeEventListener("online", schedule);
   };
 }, []);
 useEffect(()=>{
  if(!("serviceWorker" in navigator))return;
  const register=()=>navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>console.warn("Service worker registration failed"));
  if(document.readyState==="complete")void register();
  else window.addEventListener("load",register,{once:true});
  return()=>window.removeEventListener("load",register);
 },[]);
 return null;
}
