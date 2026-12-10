"use client";
import {createBrowserClient} from "@supabase/ssr";
import {useEffect,useState} from "react";
import {SUPABASE_ANON_KEY,SUPABASE_URL,WEB_MODE} from "@/lib/config";
import {KoIcon} from "./KoIcon";

/** Where the dashboard lives: its own host in production (koshiyam.app keeps /admin closed), /admin on previews. */
export function adminUrl(hostname:string):string{
 return hostname==="koshiyam.app"||hostname.endsWith(".koshiyam.app")?"https://admin.koshiyam.app":"/admin";
}

/**
 * The founder opens the full dashboard. An authorised operator opens only the delegated workspace.
 */
export function FounderAdminLink({lang,className="ks-admin-link"}:{lang:"bg"|"en";className?:string}){
 const [href,setHref]=useState<string|null>(null);
 useEffect(()=>{
  let alive=true;
  const db=createBrowserClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  db.auth.getSession().then(async({data})=>{
   if(!data.session) return;
   const {data:founder,error}=await db.rpc("am_i_founder");
   if(!error&&founder===true){
    if(alive) setHref(adminUrl(window.location.hostname));
    return;
   }
   if (!alive || WEB_MODE !== "qa") return;
   const response = await fetch("/app/api/family-pack-interest", { cache: "no-store", redirect: "error" });
   if (!response.ok) return;
   const { operator } = await response.json();
   if(alive&&operator===true) setHref("/app/family-pack-operator");
  }).catch(()=>{});
  return ()=>{alive=false;};
 },[]);
 if(!href) return null;
 return <a className={className} href={href}><KoIcon name="shield" size={17}/>{href==="/app/family-pack-operator"?(lang==="en"?"Admin · Family pack":"Админ · Семеен пакет"):(lang==="en"?"Admin":"Админ")}</a>;
}
