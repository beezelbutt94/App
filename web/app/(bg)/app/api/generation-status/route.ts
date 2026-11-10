import {userApi,noStore} from "@/lib/userApi";
export async function GET(request:Request){
 const {db,user}=await userApi();if(!user)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 const id=new URL(request.url).searchParams.get("id")??"";
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:"Невалидно меню."},{status:400,headers:noStore});
 // RLS authorizes the menu. Poll a tiny status projection, never entire plans or grocery lists.
 const {data,error}=await db.from("menus").select("status").eq("id",id).maybeSingle();
 if(error)return Response.json({error:"Статусът не може да се зареди."},{status:503,headers:noStore});
 if(!data)return Response.json({error:"Менюто не е достъпно."},{status:404,headers:noStore});
 return Response.json({status:data.status},{headers:noStore});
}
