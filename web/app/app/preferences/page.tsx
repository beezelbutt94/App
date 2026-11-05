"use client";
import Link from "next/link";
import {createBrowserClient} from "@supabase/ssr";
import {useEffect,useMemo,useState,type FormEvent} from "react";
import {SUPABASE_URL,SUPABASE_ANON_KEY} from "@/lib/config";
type Pref={budget_eur:number;timeframe_days:number;household_adults:number;household_children:number;meals_per_day:number};
const initial:Pref={budget_eur:80,timeframe_days:7,household_adults:2,household_children:0,meals_per_day:3};
export default function Preferences(){
  const db=useMemo(()=>createBrowserClient(SUPABASE_URL,SUPABASE_ANON_KEY),[]);
  const [prefs,setPrefs]=useState<Pref>(initial);
  const [userId,setUserId]=useState<string|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(true);
  useEffect(()=>{let active=true;(async()=>{
    const {data:{user}}=await db.auth.getUser();
    if(!active)return;
    if(!user){window.location.replace("/app/login");return;}
    setUserId(user.id);
    const {data,error}=await db.from("preferences").select("budget_eur,timeframe_days,household_adults,household_children,meals_per_day").eq("user_id",user.id).maybeSingle();
    if(!active)return;
    if(error)setMessage("Неуспешно зареждане: "+error.message);
    else if(data)setPrefs({budget_eur:Number(data.budget_eur),timeframe_days:data.timeframe_days,household_adults:data.household_adults,household_children:data.household_children,meals_per_day:data.meals_per_day});
    setBusy(false);
  })();return()=>{active=false}},[db]);
  async function save(e:FormEvent){e.preventDefault();if(!userId)return;setBusy(true);setMessage("");
    const {error}=await db.from("preferences").upsert({user_id:userId,...prefs},{onConflict:"user_id"});
    setMessage(error?"Неуспешно запазване: "+error.message:"Настройките са запазени.");
    setBusy(false);
  }
  const field=(key:keyof Pref,label:string,min:number,max:number)=><label style={{display:"grid",gap:4}} key={key}>{label}<input type="number" min={min} max={max} step={key==="budget_eur"?"0.01":"1"} required value={prefs[key]} onChange={e=>setPrefs(p=>({...p,[key]:Number(e.target.value)}))} style={{padding:12}} /></label>;
  return <main className="wrap" style={{maxWidth:650,paddingTop:32,paddingBottom:64}}>
    <Link href="/app">← Моите менюта</Link><h1>Настройки на домакинството</h1>
    <p>Използват се от Android и Web. Алергиите и изборът на магазини засега се редактират от Android.</p>
    <form onSubmit={save} className="card" style={{display:"grid",gap:16}}>
      {field("budget_eur","Бюджет (€)",1,100000)}
      {field("timeframe_days","Дни",1,31)}
      {field("household_adults","Възрастни",1,12)}
      {field("household_children","Деца",0,12)}
      {field("meals_per_day","Хранения на ден",1,5)}
      <button disabled={busy||!userId} type="submit" style={{padding:12}}>{busy?"Зареждане…":"Запази"}</button>
      {message&&<p role="status">{message}</p>}
    </form>
  </main>;
}
