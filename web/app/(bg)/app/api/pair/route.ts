import { qaApiFetch } from "@/lib/qaApiFetch";
import { API_BASE_URL } from "@/lib/config";
import {noStore,sameOrigin,userApi,limitedJson} from "@/lib/userApi";
export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:"Невалиден източник."},{status:403,headers:noStore});
 const {db,user}=await userApi();if(!user)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 try{
  const body=await limitedJson(request) as Record<string,unknown>;
  if(!["create","status","approve","cancel"].includes(String(body.action)))return Response.json({error:"Невалидно действие."},{status:400,headers:noStore});
  const {data:{session}}=await db.auth.getSession();if(!session)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
  const upstream=await qaApiFetch(`${API_BASE_URL}/api/auth/pair`,{redirect:"error",method:"POST",headers:{Authorization:`Bearer ${session.access_token}`,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(15000)});
  const data=await upstream.json();
  if(!upstream.ok)return Response.json({error:upstream.status===503?"Свързването с QR още не е активирано. Опитай по-късно.":upstream.status===410?"Кодът е изтекъл или вече е използван. Създай нов.":"Неуспешно свързване. Провери кода и опитай отново."},{status:upstream.status,headers:noStore});
  return Response.json(data,{headers:noStore});
 }catch{return Response.json({error:"Услугата за свързване не е достъпна."},{status:503,headers:noStore});}
}
