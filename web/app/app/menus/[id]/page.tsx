"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useMemo, useState } from "react";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/config";
type Menu = { id:string; start_date:string; days:number; status:string; total_cost_eur:number|null; budget_eur:number; savings_eur:number|null; plan:unknown; safety_check_passed:boolean; price_data_stale:boolean };
type Grocery = {id:string; display_name:string; quantity_needed:number; unit:string; packs:number; cost_eur:number; checked:boolean};
export default function MenuDetail() {
  const params=useParams<{id:string}>();
  const db=useMemo(()=>createBrowserClient(SUPABASE_URL,SUPABASE_ANON_KEY),[]);
  const [menu,setMenu]=useState<Menu|null>(null);
  const [items,setItems]=useState<Grocery[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    (async()=>{
      const {data:{user}}=await db.auth.getUser();
      if(!active)return;
      if(!user){window.location.replace("/app/login");return;}
      const [m,g]=await Promise.all([
        db.from("menus").select("id,start_date,days,status,total_cost_eur,budget_eur,savings_eur,plan,safety_check_passed,price_data_stale").eq("id",params.id).maybeSingle(),
        db.from("grocery_items").select("id,display_name,quantity_needed,unit,packs,cost_eur,checked").eq("menu_id",params.id).order("display_name")
      ]);
      if(!active)return;
      if(m.error||g.error)setError(m.error?.message??g.error?.message??"Неуспешно зареждане");
      else {setMenu(m.data);setItems(g.data??[]);}
      setLoading(false);
    })();
    return()=>{active=false};
  },[db,params.id]);
  return <main className="wrap" style={{paddingTop:32,paddingBottom:64}}>
    <Link href="/app">← Моите менюта</Link>
    <h1>Меню и списък за покупки</h1>
    {loading&&<p role="status">Зареждане…</p>}
    {error&&<p role="alert">{error}</p>}
    {!loading&&!error&&!menu&&<p>Менюто не е намерено или нямате достъп.</p>}
    {menu&&<><section className="card">
      <h2>{menu.start_date} · {menu.days} дни</h2>
      <p>Статус: {menu.status} · Бюджет: {menu.budget_eur} € · Сума: {menu.total_cost_eur??"—"} € · Спестявания: {menu.savings_eur??"—"} €</p>
      {menu.price_data_stale&&<p role="alert">Някои цени са остарели. Проверете в магазина.</p>}
      {!menu.safety_check_passed&&<p role="alert">Проверката за безопасност не е потвърдена. Проверявайте съставките и алергените.</p>}
      <h3>План</h3>
      {menu.status==="ready"&&menu.plan?<pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(menu.plan,null,2)}</pre>:<p>Планът още не е готов.</p>}
    </section><section className="card" style={{marginTop:20}}>
      <h2>Списък за покупки</h2>
      {items.length===0?<p>Няма продукти.</p>:<ul>{items.map(item=><li key={item.id}>{item.display_name} — {item.quantity_needed} {item.unit}, {item.packs} опаковки, {item.cost_eur} € {item.checked?"(отметнато)":""}</li>)}</ul>}
      <p className="note">Списъкът е само за преглед. Отмятането и редакцията ще бъдат добавени след проверка на правата за достъп.</p>
    </section></>}
  </main>;
}
