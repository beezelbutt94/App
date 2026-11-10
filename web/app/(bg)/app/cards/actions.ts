"use server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {sessionClient} from "@/lib/supabase";
import {parseLoyaltyCard} from "@/lib/loyaltyCards";
export async function saveCard(form:FormData){
 const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(!user)redirect("/app/login");
 let card;try{card=parseLoyaltyCard(Object.fromEntries(form));}catch{redirect("/app/cards?notice=invalid");}
 const {error}=await db.from("loyalty_cards").insert({...card,owner_id:user.id});if(error)redirect("/app/cards?notice=error");
 revalidatePath("/app/cards");redirect("/app/cards?notice=saved");
}
export async function deleteCard(form:FormData){
 const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(!user)redirect("/app/login");const id=String(form.get("id")??"");
 if(!/^[0-9a-f-]{36}$/.test(id))redirect("/app/cards?notice=invalid");
 const {error}=await db.from("loyalty_cards").delete().eq("id",id).eq("owner_id",user.id);if(error)redirect("/app/cards?notice=error");revalidatePath("/app/cards");redirect("/app/cards?notice=removed");
}
