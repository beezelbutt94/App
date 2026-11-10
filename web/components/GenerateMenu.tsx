"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
export default function GenerateMenu({pendingId=null,freeAvailable=false}:{pendingId?:string|null;freeAvailable?:boolean}){
 const router=useRouter();const [pending,setPending]=useState(pendingId);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const started=useRef(false);
 useEffect(()=>{setPending(pendingId)},[pendingId]);
 useEffect(()=>{if(!pending)return;let ticks=0;const timer=setInterval(()=>{router.refresh();if(++ticks>=40){clearInterval(timer);setError("Генерирането отнема повече време. Обнови историята, преди да опиташ отново.");}},3000);return()=>clearInterval(timer)},[pending,router]);
 async function generate(){if(started.current||pending)return;started.current=true;setBusy(true);setError("");try{const r=await fetch("/app/api/generate",{method:"POST"});const body=await r.json();if(!r.ok)throw Error(body.error);setPending(body.menu_id);router.refresh();}catch(e){setError(e instanceof Error?e.message:"Неуспешно генериране.");}finally{started.current=false;setBusy(false)}}
 return <section className="card generate-card" id="generate-menu"><div><h2>{freeAvailable?"Твоето първо безплатно меню":"Създай ново меню"}</h2><p>{freeAvailable?"До 3 дни, според твоето домакинство, бюджет, магазини и алергии.":"Използваме запазените предпочитания и текущите налични цени."}</p></div><button className="btn" onClick={generate} disabled={busy||Boolean(pending)}>{busy?"Изпращаме…":pending?"Менюто се подготвя…":freeAvailable?"Генерирай безплатно меню":"Генерирай меню"}</button>{pending&&<p role="status">Можеш да останеш тук. Менюто и покупките ще се покажат автоматично, когато са готови.</p>}{error&&<p role="alert">{error}</p>}</section>
}
