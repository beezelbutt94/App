"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
export default function GenerateMenu({pendingId=null,freeAvailable=false}:{pendingId?:string|null;freeAvailable?:boolean}){
 const router=useRouter();const [pending,setPending]=useState(pendingId);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const started=useRef(false);
 useEffect(()=>{setPending(pendingId)},[pendingId]);
 useEffect(()=>{
  if(!pending)return;let ticks=0;let active=true;let inflight=false;const controller=new AbortController();
  const deadline=setTimeout(()=>{active=false;controller.abort();clearInterval(timer);setError("Генерирането отнема повече време. Обнови историята, преди да опиташ отново.");},300000);
  const timer=setInterval(async()=>{if(inflight)return;inflight=true;try{
   const r=await fetch(`/app/api/generation-status?id=${encodeURIComponent(pending)}`,{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});const body=await r.json();
   if(!active)return;
   if(!r.ok){if([401,404].includes(r.status)){clearInterval(timer);clearTimeout(deadline);setError(body.error);}return;}
   setError("");
   if(body.status!=="generating"){clearInterval(timer);clearTimeout(deadline);setPending(null);if(body.status==="failed")setError("Не успяхме да създадем меню. Провери настройките и опитай отново.");router.refresh();}
  }catch{if(active)setError("Връзката прекъсна. Проверяваме отново автоматично.");}
  finally{inflight=false;if(++ticks>=100){clearInterval(timer);clearTimeout(deadline);if(active)setError("Генерирането отнема повече време. Обнови историята, преди да опиташ отново.");}}},3000);
  return()=>{active=false;controller.abort();clearInterval(timer);clearTimeout(deadline)};
 },[pending,router]);
 const [canShare,setCanShare]=useState(false);
 const [shareReady,setShareReady]=useState(false);
 async function shareReward(){
  if(started.current||pending)return;
  started.current=true;
  setBusy(true);
  setError("");
  try{
   if(!shareReady){
    const url="https://koshiyam.app/?utm_source=member_share&utm_medium=referral";
    if(navigator.share) await navigator.share({title:"КоШиЯм",url});
    else await navigator.clipboard.writeText(url);
    setShareReady(true);
   }
   const result=await fetch("/app/api/share-reward",{method:"POST",signal:AbortSignal.timeout(25000)});
   const body=await result.json();
   if(!result.ok)throw Error(body.error);
   setCanShare(false);
   setShareReady(false);
   setError(body.available?"Отключи още едно меню. Натисни „Генерирай меню“.":"Месечната награда вече е използвана.");
  }catch(e){
   if(!(e instanceof Error && e.name==="AbortError"))setError("Не успяхме да отключим наградата. Опитай отново.");
  }finally{started.current=false;setBusy(false)}
 }
 async function generate(){if(started.current||pending)return;started.current=true;setBusy(true);setError("");try{const r=await fetch("/app/api/generate",{method:"POST",signal:AbortSignal.timeout(25000)});const body=await r.json();setCanShare(body.code==="share_reward_available");if(!r.ok)throw Error(body.error);setPending(body.menu_id);router.refresh();}catch(e){setError(e instanceof Error?e.message:"Неуспешно генериране.");}finally{started.current=false;setBusy(false)}}
 return <section className="card generate-card" id="generate-menu"><div><h2>{freeAvailable?"Твоето първо безплатно меню":"Създай ново меню"}</h2><p>{freeAvailable?"До 3 дни, според твоето домакинство, бюджет, магазини и алергии.":"Използваме запазените предпочитания и текущите налични цени."}</p></div><button className="btn" onClick={generate} disabled={busy||Boolean(pending)}>{busy?"Изпращаме…":pending?"Менюто се подготвя…":freeAvailable?"Генерирай безплатно меню":"Генерирай меню"}</button>{canShare&&<button className="btn secondary" onClick={shareReward} disabled={busy||Boolean(pending)}>{shareReady?"Опитай да отключиш отново":"Сподели и отключи още едно меню"}</button>}{pending&&<p role="status">Можеш да останеш тук. Менюто и покупките ще се покажат автоматично, когато са готови.</p>}{error&&<p role="alert">{error}</p>}</section>
}
