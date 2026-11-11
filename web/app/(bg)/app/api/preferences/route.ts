import { noStore,sameOrigin,userApi,limitedJson } from "@/lib/userApi";
import {validatePreferences} from "@/lib/onboarding";
export async function POST(request:Request) {
 if(!sameOrigin(request))return Response.json({error:"Невалиден източник."},{status:403,headers:noStore});
 const {db,user}=await userApi();if(!user)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 try {
  const raw=await limitedJson(request) as Record<string,unknown>;
  const {data:allergens,error:ae}=await db.from("allergens").select("code");if(ae)throw Error("Каталогът с алергени не е достъпен.");
  const values=validatePreferences(raw,(allergens??[]).map(a=>a.code));
  const {data:stores,error:se}=await db.from("stores").select("id").in("id",values.preferred_store_ids).eq("is_active",true);
  if(se||stores?.length!==values.preferred_store_ids.length)throw Error("Магазин вече не е достъпен. Избери отново.");
  const {data:old,error:oe}=await db.from("preferences").select("updated_at,diet,diet_groups").eq("user_id",user.id).maybeSingle();
  if(oe)throw Error("Настройките не могат да се заредят.");
  if(old && raw.expected_updated_at!==old.updated_at)return Response.json({error:"Настройките са променени от друго устройство. Презареди страницата."},{status:409,headers:noStore});
  if(old?.diet!==values.diet && Array.isArray(old?.diet_groups)&&old.diet_groups.length)throw Error("Това домакинство има отделни режими. Промени ги заедно в настройките за домакинство.");
  if(values.allergies.length){
   const consent=await db.from("consents").insert({user_id:user.id,document:"privacy",version:"allergen-filtering-1",accepted:true,locale:"bg"});
   if(consent.error)throw Error("Съгласието не може да бъде записано. Опитай отново.");
  }
  const row={...values,updated_at:new Date().toISOString()};
  // Update only the edited fields: preserve pantry, preferred ingredients, calorie target and mixed diet groups.
  const result=old ? await db.from("preferences").update(row).eq("user_id",user.id).eq("updated_at",old.updated_at).select("updated_at").maybeSingle()
   : await db.from("preferences").insert({...row,user_id:user.id}).select("updated_at").single();
  if(result.error) return Response.json({error:"Неуспешен запис. Презареди и опитай отново."},{status:409,headers:noStore});
  if(!result.data)return Response.json({error:"Настройките са променени от друго устройство."},{status:409,headers:noStore});
  return Response.json({saved:true,updated_at:result.data.updated_at},{headers:noStore});
 }catch(e){return Response.json({error:e instanceof SyntaxError?"Невалидна заявка.":e instanceof Error?e.message:"Невалидни настройки."},{status:400,headers:noStore});}
}
