import { backendHeaders } from "@/lib/backendHeaders";
import { API_BASE_URL } from "@/lib/config";
import {noStore,sameOrigin,userApi} from "@/lib/userApi";
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:"Невалиден източник."},{status:403,headers:noStore});
 const {db,user}=await userApi();if(!user)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 const {data:{session}}=await db.auth.getSession();if(!session)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 try{
  if (process.env.VERCEL_ENV === "preview") {
   const upstream = new URL(API_BASE_URL);
   if (!process.env.API_BASE_URL?.trim() || upstream.protocol !== "https:" ||
       upstream.hostname.replace(/\.$/, "") === "api.koshiyam.app") {
    return Response.json({error:"Тестовата услуга за менюта не е настроена."},{status:503,headers:noStore});
   }
  }
  const response=await fetch(`${API_BASE_URL}/api/plan/generate`,{method:"POST",headers:await backendHeaders(API_BASE_URL,session.access_token,true),body:"{}",signal:AbortSignal.timeout(20000),cache:"no-store",redirect:"error"});
  const body=await response.json();
  if(response.status===202 && typeof body.menu_id==="string")return Response.json({menu_id:body.menu_id,status:"generating"},{status:202,headers:noStore});
  const messages:Record<number,string>={401:"Сесията е изтекла. Влез отново.",402:"Безплатното меню е използвано. Необходим е активен абонамент.",409:"Провери предпочитанията или изчакай текущото генериране.",422:"Няма подходящо меню за избрания бюджет, магазини и ограничения. Коригирай настройките.",429:"Достигнат е лимитът. Опитай по-късно."};
  const code=body?.error?.code;
  return Response.json({code,error:code==="share_reward_available"?"Сподели КоШиЯм, за да отключиш още едно меню този месец.":code==="household_member"?"Менютата се създават от организатора на твоето домакинство.":messages[response.status]??"Менюто не може да се създаде в момента. Опитай отново."},{status:response.ok?502:response.status,headers:noStore});
 }catch{return Response.json({error:"Няма връзка с услугата. Провери историята преди повторен опит."},{status:503,headers:noStore});}
}
