import { productLabelsPending } from "@/lib/retailLabelMessage";
import {noStore,sameOrigin,userApi} from "@/lib/userApi";
import {apiBaseUrl} from "@/lib/config";
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:"Невалиден източник."},{status:403,headers:noStore});
 const {db,user}=await userApi();if(!user)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 const {data:{session}}=await db.auth.getSession();if(!session)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 try{
  // Fixed upstream, verified session; the existing API enforces free allowance, RLS, household roles and quotas.
  const response=await fetch(`${apiBaseUrl()}/api/plan/generate`,{method:"POST",headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(20000),cache:"no-store"});
  const body=await response.json();
  if(response.status===202 && typeof body.menu_id==="string")return Response.json({menu_id:body.menu_id,status:"generating"},{status:202,headers:noStore});
  if(body?.error?.code==="unverified_product_labels")return Response.json({error:productLabelsPending},{status:409,headers:noStore});
  const messages:Record<number,string>={401:"Сесията е изтекла. Влез отново.",402:"Безплатното меню е използвано. Необходим е активен абонамент.",409:"Провери предпочитанията или изчакай текущото генериране.",422:"Няма подходящо меню за избрания бюджет, магазини и ограничения. Коригирай настройките.",429:"Достигнат е лимитът. Опитай по-късно."};
  return Response.json({error:body?.error?.code==="household_member"?"Менютата се създават от организатора на твоето домакинство.":messages[response.status]??"Менюто не може да се създаде в момента. Опитай отново."},{status:response.ok?502:response.status,headers:noStore});
 }catch{return Response.json({error:"Няма връзка с услугата. Провери историята преди повторен опит."},{status:503,headers:noStore});}
}
