"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { parseMenuOptions } from "@/lib/menuOptions";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const ingredientId = /^[a-z0-9_]{1,80}$/;

export async function changeHouseholdStock(form: FormData) {
  const db = await sessionClient();
  const {data:{user},error:authError} = await db.auth.getUser();
  if (!user || authError) redirect("/app/login");
  const kind = String(form.get("kind") ?? "");
  const op = String(form.get("operation") ?? "");
  const id = String(form.get("id") ?? "");
  if (!["pantry","store"].includes(kind) || !["add","remove"].includes(op) ||
      (kind==="store" && !uuid.test(id)) || (kind==="pantry" && !ingredientId.test(id)))
    redirect("/app/preferences?notice=invalid");

  const {data:prefs,error:prefError}=await db.from("preferences")
    .select("pantry,preferred_store_ids,updated_at")
    .eq("user_id",user.id).maybeSingle();
  if (prefError || !prefs) redirect("/app/preferences?notice=unavailable");

  if (op === "add" && kind === "pantry") {
    const {data:ingredient,error}=await db.from("ingredients").select("id")
      .eq("id",id).eq("perishability","stable").maybeSingle();
    if (error || !ingredient) redirect("/app/preferences?notice=invalid");
  }
  if (op === "add" && kind === "store") {
    const {data:store,error}=await db.from("stores").select("id").eq("id",id)
      .eq("is_active",true).maybeSingle();
    if (error || !store) redirect("/app/preferences?notice=invalid");
  }
  const column=kind==="pantry"?"pantry":"preferred_store_ids";
  const old: string[]=Array.isArray(prefs[column])?prefs[column].filter((v:unknown):v is string=>typeof v==="string"):[];
  const next=op==="add" ? [...new Set([...old,id])] : old.filter(x=>x!==id);
  if ((kind==="pantry" && next.length>200) || (kind==="store" && next.length>3))
    redirect("/app/preferences?notice=limit");
  // Optimistic check: do not silently replace edits made on Android during this request.
  const {data, error}=await db.from("preferences")
    .update({[column]:next,updated_at:new Date().toISOString()})
    .eq("user_id",user.id).eq("updated_at",prefs.updated_at)
    .select("user_id").maybeSingle();
  if (error) redirect("/app/preferences?notice=error");
  if (!data) redirect("/app/preferences?notice=conflict");
  revalidatePath("/app/preferences");
  redirect("/app/preferences?notice=saved");
}

/**
 * Persist only the user's chosen soft preferences. No service role, no Admin auth,
 * no changes to existing menus. RLS and optimistic revision protect concurrent edits.
 */
export async function saveMenuPersonalization(form: FormData) {
  const options = parseMenuOptions(form);
  if (!options) redirect("/app/preferences?notice=invalid");
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (!user || authError) redirect("/app/login");
  const { data: prefs, error: readError } = await db.from("preferences")
    .select("updated_at").eq("user_id", user.id).maybeSingle();
  if (readError || !prefs) redirect("/app/preferences?notice=unavailable");
  const { data, error } = await db.from("preferences")
    .update({ ...options, updated_at: new Date().toISOString() })
    .eq("user_id", user.id).eq("updated_at", prefs.updated_at)
    .select("user_id").maybeSingle();
  if (error) redirect("/app/preferences?notice=error");
  if (!data) redirect("/app/preferences?notice=conflict");
  revalidatePath("/app/preferences");
  redirect("/app/preferences?notice=saved");
}
