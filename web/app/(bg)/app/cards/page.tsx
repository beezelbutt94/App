import "./wallet.css";
import {offlineWalletEnabled} from "@/lib/offlineWalletFlag";
import OfflineWallet from "@/components/OfflineWallet";
import {redirect} from "next/navigation";
import {AppShell} from "@/components/AppShell";
import {sessionClient} from "@/lib/supabase";
import {cardChains} from "@/lib/loyaltyCards";
import {saveCard,deleteCard} from "./actions";

export const dynamic="force-dynamic";
export default async function Cards({searchParams}:{searchParams:Promise<{notice?:string}>}){
 const db=await sessionClient();
 const {data:{user}}=await db.auth.getUser();
 if(!user)redirect("/app/login");
 const {notice}=await searchParams;
 const {data,error}=await db.from("loyalty_cards").select("id,label,chain_code,barcode_format").eq("owner_id",user.id).order("label").limit(20);
 const cards=data??[];
 const messages:Record<string,string>={
  saved:"Картата е запазена в профила.",
  removed:"Картата е премахната от профила.",
  invalid:"Провери номера, формата и контролната цифра на баркода.",
  error:"Картата не може да се запази. Лимитът е 20 карти. Опитай отново по-късно."
 };
 return <AppShell userId={user.id}>
  <div className="wrap ks-app-page">
   <header className="ks-wallet-header">
    <p className="ks-wallet-eyebrow">Моят портфейл</p>
    <h1>Карти за отстъпки</h1>
    <p>Твоите клиентски карти, подредени за бързо сканиране на касата.</p>
    <p className="ks-wallet-count" aria-live="polite">{cards.length} от 20 карти</p>
   </header>
   {notice&&messages[notice]&&<p className="ks-wallet-notice" role="status">{messages[notice]}</p>}
   {!error&&offlineWalletEnabled()&&<OfflineWallet userId={user.id}
     cards={cards.map(card=>({id:card.id,chain:cardChains[card.chain_code as keyof typeof cardChains]??"Магазин"}))}/>}
   <section aria-labelledby="wallet-list-title">
    <h2 id="wallet-list-title">Запазени карти</h2>
    {error?<p role="alert">Портфейлът с карти още не е достъпен. Опитай по-късно.</p>:<>
     <div className="ks-wallet-grid">{cards.map(card=><article className="ks-wallet-card" key={card.id}>
      <div className="ks-wallet-card-top">
       <p className="ks-wallet-chain">{cardChains[card.chain_code as keyof typeof cardChains]??card.chain_code}</p>
       <h3>{card.label}</h3>
      </div>
      <div className="ks-wallet-barcode">
       {/* This authenticated endpoint intentionally never reveals the barcode in HTML or JS state. */}
       <img src={`/app/cards/${card.id}/barcode`} alt={`Код за сканиране на карта ${card.label}`} loading="lazy"/>
      </div>
      <div className="ks-wallet-card-bottom">
       <span>{card.barcode_format==="QR_CODE"?"QR код":"Линеен баркод"}</span>
       <form action={deleteCard}>
        <input type="hidden" name="id" value={card.id}/>
        <button className="btn secondary" type="submit" aria-label={`Премахни карта ${card.label}`}>Премахни</button>
       </form>
      </div>
     </article>)}</div>
     {cards.length===0&&<div className="ks-wallet-empty"><h3>Все още нямаш добавени карти</h3><p>Добави първата от формата по-долу. Избери същия формат като оригиналния код.</p></div>}
    </>}
   </section>
   {!error&&<details className="card ks-wallet-add" open={cards.length===0}>
    <summary>Добави клиентска карта</summary>
    <form action={saveCard} className="form">
     <label>Магазин<select name="chain_code">{Object.entries(cardChains).map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>
     <label>Име на картата<input name="label" maxLength={80} required placeholder="Моята карта"/></label>
     <label>Формат на оригиналния баркод<select name="barcode_format"><option value="CODE_128">CODE 128 (линеен)</option><option value="EAN_13">EAN-13 (13 цифри)</option><option value="EAN_8">EAN-8 (8 цифри)</option><option value="QR_CODE">QR код</option></select></label>
     <label>Номер / точна стойност на кода<input name="barcode_value" maxLength={512} required autoComplete="off" spellCheck={false}/></label>
     <button className="btn" type="submit">Запази карта</button>
    </form>
   </details>}
   <aside className="ks-wallet-help" aria-label="Важно за картите">
    <h2>Как работи?</h2>
    <p>{offlineWalletEnabled()?"За офлайн достъп избери „Запази всички за 24 часа“.":"За показване на картите е необходим интернет."} На касата увеличи яркостта на екрана за по-лесно сканиране.</p>
    <p><strong>Важно:</strong> Динамичните QR кодове и купоните, които се активират само в приложението на магазина, не могат да се заменят със статично изображение. Запази само собствените си клиентски карти.</p>
   </aside>
  </div>
 </AppShell>;
}
