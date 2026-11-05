"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { parseRecipeDraft } from "@/lib/personalRecipes";

export async function savePersonalRecipeDraft(form: FormData) {
  const draft=parseRecipeDraft(form);
  if (!draft) redirect("/app/recipes?notice=invalid");
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if (authError || !user) redirect("/app/login");
  const {count,error:countError}=await db.from("personal_recipe_drafts")
    .select("id",{count:"exact",head:true}).eq("owner_id",user.id);
  if(countError) redirect("/app/recipes?notice=unavailable");
  if((count??0)>=200) redirect("/app/recipes?notice=limit");
  const {error}=await db.from("personal_recipe_drafts").insert({
    ...draft,owner_id:user.id,status:"needs_review",allergy_verification:"unverified"
  });
  if(error) redirect("/app/recipes?notice=error");
  revalidatePath("/app/recipes");
  redirect("/app/recipes?notice=saved");
}
