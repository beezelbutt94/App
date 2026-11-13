"use client";
import Link from "next/link";
import {createBrowserClient} from "@supabase/ssr";
import {useEffect,useState} from "react";
import {SUPABASE_ANON_KEY,SUPABASE_URL} from "@/lib/config";
import {KoIcon} from "./KoIcon";
import {FounderAdminLink} from "./FounderAdminLink";
export function AuthNav({lang}:{lang:"bg"|"en"}){
 const [state,setState]=useState<"checking"|"guest"|"user">("checking");
 useEffect(()=>{
  let alive=true;
  const db=createBrowserClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  db.auth.getUser().then(({data,error})=>{if(alive)setState(!error&&data.user?"user":"guest");}).catch(()=>{if(alive)setState("guest");});
  const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>{if(alive)setState(session?.user?"user":"guest");});
  return ()=>{alive=false;subscription.unsubscribe();};
 },[]);
 const en=lang==="en";
 return <div className="ks-auth" aria-label={en?"Account":"Профил"}>
 {state==="checking"?<span className="ks-auth-pending" role="status">{en?"Checking session…":"Проверка на профила…"}</span>:state==="user"?<>
 <FounderAdminLink lang={lang}/>
 <Link className="ks-account-link" href="/app"><KoIcon name="home" size={17}/>{en?"My dashboard":"Моето табло"}</Link>
 <form action="/app/sign-out" method="post"><button className="ks-signout" type="submit">{en?"Sign out":"Изход"}</button></form>
 </>:<>
 <Link className="ks-signin" href={en?"/en/app/login":"/app/login"}>{en?"Log in":"Вход"}</Link>
 <Link className="ks-signup" href={en?"/en/app/login?mode=register":"/app/login?mode=register"}>{en?"Create account":"Създай профил"}<KoIcon name="arrow" size={16}/></Link>
 </>}</div>;
}
