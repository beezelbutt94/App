import {userApi,noStore} from "@/lib/userApi";
export async function GET(request:Request){
 const {db,user}=await userApi();if(!user)return Response.json({error:"Влез отново."},{status:401,headers:noStore});
 const city=(new URL(request.url).searchParams.get("city")??"").trim().slice(0,70).replace(/[%_,()]/g,"");
 if(city.length<2)return Response.json({stores:[]},{headers:noStore});
 const {data,error}=await db.from("stores").select("id,name,city,chain_code").ilike("city",`%${city}%`).eq("is_active",true).order("name").limit(60);
 return Response.json(error?{error:"Магазините не могат да се заредят."}:{stores:data},{status:error?503:200,headers:noStore});
}
