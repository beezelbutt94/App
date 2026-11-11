import {redirect} from "next/navigation";
import {sessionClient} from "@/lib/supabase";
import {needsOnboarding} from "@/lib/onboarding";
import {AppShell} from "@/components/AppShell";
import Onboarding, {type PreferenceChoices} from "@/components/Onboarding";
export const dynamic="force-dynamic";
export default async function OnboardingPage(){
 const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(!user)redirect("/app/login");
 const [prefs,allergens,profile]=await Promise.all([db.from("preferences").select("diet,budget_eur,timeframe_days,household_adults,household_children,children_ages,allergies,preferred_store_ids,excluded_ingredients,meals_per_day,updated_at").eq("user_id",user.id).maybeSingle(),db.from("allergens").select("code,name_bg").order("name_bg"),db.from("profiles").select("free_plans_used").eq("id",user.id).single()]);
 const ids=prefs.data?.preferred_store_ids??[];const stores=ids.length?await db.from("stores").select("id,name,city,chain_code").in("id",ids):{data:[],error:null};
 const error=prefs.error||allergens.error||profile.error||stores.error;
 return <AppShell><div className="wrap">{error?<p role="alert">Настройките не могат да се заредят. Презареди страницата, преди да продължиш.</p>:<Onboarding initial={prefs.data as PreferenceChoices|null} allergens={allergens.data??[]} selectedStores={stores.data??[]} first={profile.data?.free_plans_used===0&&needsOnboarding(prefs.data)}/>}</div></AppShell>;
}
