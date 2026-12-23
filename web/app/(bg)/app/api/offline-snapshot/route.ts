import {userApi,noStore} from "@/lib/userApi";
import {LIST_COLUMNS,listItems} from "@/lib/ingredientList";
/** Signed-in, RLS-scoped payload; no service role or public caching. Two small statements per call. */
export async function GET(){
 const {db,user}=await userApi();
 if(!user)return Response.json({error:"Unauthorized"},{status:401,headers:noStore});
 const {data:menus,error:me}=await db.from("menus")
  .select("id,start_date,days,status,plan,safety_check_passed")
  .eq("status","ready").order("created_at",{ascending:false}).limit(1);
 if(me)return Response.json({error:"Menu temporarily unavailable"},{status:503,headers:noStore});
 const menu=menus?.[0];
 if(!menu)return Response.json({menu:null,groceries:[]},{headers:noStore});
 const {data:groceries,error:ge}=await db.from("grocery_items")
  .select(LIST_COLUMNS).eq("menu_id",menu.id).order("id").limit(501);
 if(ge || (groceries??[]).length>500)return Response.json({error:"Incomplete shopping list"},{status:503,headers:noStore});
 return Response.json({menu,groceries:listItems(groceries)},{headers:noStore});
}
