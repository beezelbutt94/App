"use client";
import {createBrowserClient} from "@supabase/ssr";
import {useEffect,useState} from "react";
import {SUPABASE_ANON_KEY,SUPABASE_URL} from "@/lib/config";
import {KoIcon} from "./KoIcon";

/** Where the dashboard lives: its own host in production (koshiyam.app keeps /admin closed), /admin on previews. */
export function adminUrl(hostname:string):string{
 return hostname==="koshiyam.app"||hostname.endsWith(".koshiyam.app")?"https://admin.koshiyam.app":"/admin";
}

/**
 * Shown only to the founder. The database answers (am_i_founder checks the session, the founder's verified address and
 * the admin grant), so no address or role list ships to the browser. The dashboard itself checks again on every request.
 */
export function FounderAdminLink({lang,className="ks-admin-link"}:{lang:"bg"|"en";className?:string}){
 const [href,setHref]=useState<string|null>(null);
 useEffect(()=>{
  let alive=true;
  const db=createBrowserClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  db.auth.getSession().then(async({data})=>{
   if(!data.session) return;
   const {data:founder,error}=await db.rpc("am_i_founder");
   if(alive&&!error&&founder===true) setHref(adminUrl(window.location.hostname));
  }).catch(()=>{});
  return ()=>{alive=false;};
 },[]);
 if(!href) return null;
 return <a className={className} href={href}><KoIcon name="shield" size={17}/>{lang==="en"?"Admin":"Админ"}</a>;
}
