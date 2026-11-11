"use client";
import {useMemo,useState} from "react";
import {changeHouseholdStock} from "@/app/(bg)/app/preferences/actions";
import {grocerySectionLabel} from "@/lib/groceryPresentation";
type Ingredient={id:string;name_bg:string;category:string|null};
/** Compact, searchable pantry editor using the existing server action and optimistic DB guard. */
export default function PantryPicker({available,selected}:{available:Ingredient[];selected:Ingredient[]}){
 const [query,setQuery]=useState("");
 const search=query.trim().toLocaleLowerCase("bg");
 const shown=useMemo(()=>available.filter(x=>x.name_bg.toLocaleLowerCase("bg").includes(search)),[available,search]);
 const grouped=useMemo(()=>{
  const by=new Map<string,Ingredient[]>();
  for(const item of shown){const group=grocerySectionLabel(item.category);by.set(group,[...(by.get(group)??[]),item]);}
  return [...by].map(([label,items])=>({label,items}));
 },[shown]);
 return <div className="pantry-editor">
  <h3>Налични вкъщи <span className="note">({selected.length})</span></h3>
  {selected.length===0?<p className="note">Все още няма отбелязани продукти.</p>:
   <ul className="pantry-chips">{selected.map(item=><li key={item.id}>
    <form action={changeHouseholdStock}><input type="hidden" name="kind" value="pantry"/>
     <input type="hidden" name="operation" value="remove"/><input type="hidden" name="id" value={item.id}/>
     <button type="submit" aria-label={`Премахни ${item.name_bg} от наличностите`}>{item.name_bg} ×</button>
    </form>
   </li>)}</ul>}
  <label className="pantry-search" htmlFor="pantry-search">Добави траен продукт
   <input id="pantry-search" type="search" value={query} onChange={e=>setQuery(e.target.value)}
      placeholder="Търси брашно, леща, масло…" autoComplete="off"/>
  </label>
  <p className="note" aria-live="polite">{shown.length} налични за добавяне</p>
  <div className="pantry-categories">{grouped.map(section=><details key={section.label} open={search?true:undefined}>
   <summary>{section.label} <span>({section.items.length})</span></summary>
   <ul>{section.items.map(item=><li key={item.id}>
    <span>{item.name_bg}</span>
    <form action={changeHouseholdStock}>
      <input type="hidden" name="kind" value="pantry"/>
      <input type="hidden" name="operation" value="add"/>
      <input type="hidden" name="id" value={item.id}/>
      <button className="btn secondary" type="submit" aria-label={`Добави ${item.name_bg} вкъщи`}>+ Добави</button>
    </form>
   </li>)}</ul>
  </details>)}</div>
  {shown.length===0&&<p>Няма продукти по това търсене.</p>}
 </div>;
}
