"use client";
import { useRef, useState } from "react";
import { parsePastedRecipeText } from "@/lib/recipeTextImport";
import { savePersonalRecipeDraft } from "./actions";

/** Dialog is mounted only on the recipe book; other pages retain their existing navigation. */
export function AddRecipeDialog() {
  const ref=useRef<HTMLDialogElement>(null);
  const [pasted,setPasted]=useState("");
  const [title,setTitle]=useState("");
  const [ingredients,setIngredients]=useState("");
  const [instructions,setInstructions]=useState("");
  const [warnings,setWarnings]=useState<string[]>([]);
  return <>
    <button type="button" onClick={()=>ref.current?.showModal()}>+ Добави своя рецепта</button>
    <dialog ref={ref} aria-labelledby="add-recipe-heading" style={{maxWidth:"min(92vw,640px)",width:"100%",borderRadius:12,border:"1px solid #aaa",padding:"1.25rem",maxHeight:"85vh",overflowY:"auto"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"start",gap:16}}>
        <h2 id="add-recipe-heading">Добави своя рецепта</h2>
        <button type="button" aria-label="Затвори" onClick={()=>ref.current?.close()}>✕</button>
      </div>
      <p className="note">Попълни рецепта или посочи публичен HTTPS линк. Линкът ще се запази като чернова за обработка, а не ще се извлича автоматично без проверка.</p>
      <section aria-label="Преобразуване на рецепта от текст" style={{marginBottom:"1rem"}}>
        <label htmlFor="recipe-paste">Постави текст на рецепта (по избор)</label>
        <textarea id="recipe-paste" rows={5} maxLength={20000} value={pasted} onChange={e=>setPasted(e.target.value)} placeholder={"Боб чорба\\nПродукти:\\n- 400 г боб\\nПриготвяне:\\n1. Свари боба."}/>
        <button type="button" onClick={()=>{
          const parsed=parsePastedRecipeText(pasted);
          if(!parsed){setWarnings(["Не е намерен подходящ текст за обработка."]);return;}
          if(parsed.title)setTitle(parsed.title);
          if(parsed.ingredients)setIngredients(parsed.ingredients);
          if(parsed.instructions)setInstructions(parsed.instructions);
          setWarnings(parsed.warnings);
        }}>Раздели текста на съставки и стъпки</button>
        {warnings.map((warning,i)=><p role="status" className="note" key={i}>{warning}</p>)}
        <p className="note">Провери резултата преди запис. Мерките и алергените не се удостоверяват автоматично.</p>
      </section>
      <form action={savePersonalRecipeDraft} className="form">
        <label htmlFor="recipe-name">Име на рецептата *</label>
        <input id="recipe-name" name="title" minLength={2} maxLength={240} required placeholder="Напр. Боб чорба" value={title} onChange={e=>setTitle(e.target.value)}/>
        <label htmlFor="recipe-url">Линк към рецептата (по избор)</label>
        <input id="recipe-url" name="source_url" type="url" maxLength={2048} placeholder="https://..."/>
        <label htmlFor="recipe-prep">Време за приготвяне (минути)</label>
        <input id="recipe-prep" name="prep_minutes" type="number" min={0} max={1440} defaultValue={0} required/>
        <label htmlFor="recipe-servings">Брой порции</label>
        <input id="recipe-servings" name="servings" type="number" min={1} max={100} defaultValue={1} required/>
        <label htmlFor="recipe-ingredients">Съставки и количества</label>
        <textarea id="recipe-ingredients" name="ingredients_text" maxLength={12000} rows={5} placeholder="На отделен ред: 200 г картофи" value={ingredients} onChange={e=>setIngredients(e.target.value)}/>
        <label htmlFor="recipe-steps">Начин на приготвяне</label>
        <textarea id="recipe-steps" name="instructions_text" maxLength={12000} rows={5} value={instructions} onChange={e=>setInstructions(e.target.value)}/>
        <button type="submit">Запази лична рецепта</button>
      </form>
      <p className="note">Докато данните и алергените не са проверени, личните рецепти не се включват автоматично в хранителни менюта.</p>
    </dialog>
  </>;
}
