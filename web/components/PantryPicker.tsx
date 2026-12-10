"use client";
import {useMemo,useState} from "react";
import {changeHouseholdStock} from "@/app/(bg)/app/preferences/actions";
import {grocerySectionLabel} from "@/lib/groceryPresentation";
import {KoIcon} from "./KoIcon";

type Ingredient={id:string;name_bg:string;category:string|null};

/** One tap adds or removes a long-life product. Uses the existing server action (one small form per chip). */
function Chip({userId,item,operation}:{userId:string;item:Ingredient;operation:"add"|"remove"}){
 const adding=operation==="add";
 return <form action={changeHouseholdStock} className="pantry-chip-form">
  <input type="hidden" name="expectedUser" value={userId}/>
  <input type="hidden" name="kind" value="pantry"/>
  <input type="hidden" name="operation" value={operation}/>
  <input type="hidden" name="id" value={item.id}/>
  <button type="submit" className={adding?"pantry-chip":"pantry-chip is-home"}
    aria-label={adding?`Добави ${item.name_bg} към наличните вкъщи`:`Махни ${item.name_bg} от наличните вкъщи`}>
   <span aria-hidden="true" className="pantry-chip-mark">{adding?"+":"✓"}</span>{item.name_bg}
   {!adding&&<span aria-hidden="true" className="pantry-chip-x">×</span>}
  </button>
 </form>;
}

/** Pantry: what is already at home on top, then every long-life product grouped by shop section. */
export default function PantryPicker({userId,available,selected}:{userId:string;available:Ingredient[];selected:Ingredient[]}){
 const [query,setQuery]=useState("");
 const search=query.trim().toLocaleLowerCase("bg");
 const shown=useMemo(()=>available.filter(x=>x.name_bg.toLocaleLowerCase("bg").includes(search)),[available,search]);
 const grouped=useMemo(()=>{
  const by=new Map<string,Ingredient[]>();
  for(const item of shown){const group=grocerySectionLabel(item.category);by.set(group,[...(by.get(group)??[]),item]);}
  return [...by].map(([label,items])=>({label,items:items.sort((a,b)=>a.name_bg.localeCompare(b.name_bg,"bg"))}))
   .sort((a,b)=>Number(a.label==="Други продукти")-Number(b.label==="Други продукти")||a.label.localeCompare(b.label,"bg"));
 },[shown]);
 return <div className="pantry-editor" id="pantry">
  <p className="pantry-lead">Отбележи трайните продукти, които вече имаш. Менюто ги използва първо и не ги слага в списъка за пазаруване.</p>

  <section className="pantry-home" aria-labelledby="pantry-home-title">
   <div className="pantry-home-head">
    <h3 id="pantry-home-title"><KoIcon name="basket" size={18}/> Имам вкъщи</h3>
    <span className="pantry-count">{selected.length}</span>
   </div>
   {selected.length===0
    ?<p className="pantry-empty">Още нищо не е отбелязано. Докосни продукт по-долу, за да го добавиш.</p>
    :<div className="pantry-chips">{[...selected].sort((a,b)=>a.name_bg.localeCompare(b.name_bg,"bg"))
      .map(item=><Chip key={item.id} userId={userId} item={item} operation="remove"/>)}</div>}
  </section>

  <div className="pantry-search">
   <label htmlFor="pantry-search">Добави продукт</label>
   <input id="pantry-search" type="search" value={query} onChange={e=>setQuery(e.target.value)}
     placeholder="Търси: брашно, леща, ориз, масло…" autoComplete="off"/>
   <p className="note" aria-live="polite">{search?`${shown.length} намерени`:`${available.length} трайни продукта`}</p>
  </div>

  {shown.length===0
   ?<p className="pantry-empty">Няма продукт с това име. Опитай с друга дума.</p>
   :<div className="pantry-groups">{grouped.map(section=><section key={section.label} className="pantry-group">
     <h4>{section.label} <span>{section.items.length}</span></h4>
     <div className="pantry-chips">{section.items.map(item=><Chip key={item.id} userId={userId} item={item} operation="add"/>)}</div>
    </section>)}</div>}
 </div>;
}
