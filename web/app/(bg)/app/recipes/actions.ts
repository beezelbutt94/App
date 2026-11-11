"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { parseRecipeDraft } from "@/lib/personalRecipes";
import { parsePersonalRecipeExtras } from "@/lib/recipeBook";

export async function savePersonalRecipeDraft(form: FormData) {
  const draft=parseRecipeDraft(form);
  const extras=parsePersonalRecipeExtras(form);
  if (!draft||!extras) redirect("/app/recipes?notice=invalid");
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if (authError || !user) redirect("/app/login");
  const {count,error:countError}=await db.from("personal_recipe_drafts")
    .select("id",{count:"exact",head:true}).eq("owner_id",user.id);
  if(countError) redirect("/app/recipes?notice=unavailable");
  if((count??0)>=200) redirect("/app/recipes?notice=limit");
  const fields=process.env.RECIPE_BOOK_V2==="enabled" ? {...draft,...extras} : draft;
  const {error}=await db.from("personal_recipe_drafts").insert({
    ...fields,owner_id:user.id,status:"needs_review",allergy_verification:"unverified"
  });
  if(error) redirect("/app/recipes?notice=error");
  revalidatePath("/app/recipes");
  redirect("/app/recipes?notice=saved&tab=mine");
}

export async function toggleRecipePin(form: FormData) {
  if (process.env.RECIPE_BOOK_V2 !== "enabled") redirect("/app/recipes?notice=unavailable");
  const id=form.get("recipe_id"), mode=form.get("mode");
  if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||
     (mode!=="pin"&&mode!=="unpin")) redirect("/app/recipes?notice=invalid");
  const db=await sessionClient();
  const {data:{user},error}=await db.auth.getUser();
  if(error||!user)redirect("/app/login");
  if(mode==="pin"){
    const {data:published, error:pubError}=await db.from("recipe_versions")
      .select("id").eq("recipe_id",id).not("published_at","is",null).limit(1);
    if(pubError||!published?.length) redirect("/app/recipes?notice=unavailable");
    const {error:insertError}=await db.from("recipe_pins").upsert({owner_id:user.id,recipe_id:id},{onConflict:"owner_id,recipe_id",ignoreDuplicates:true});
    if(insertError)redirect("/app/recipes?notice=error");
  }else{
    const {error:deleteError}=await db.from("recipe_pins").delete().eq("owner_id",user.id).eq("recipe_id",id);
    if(deleteError)redirect("/app/recipes?notice=error");
  }
  revalidatePath("/app/recipes");
  redirect("/app/recipes?tab=pinned");
}
