import { screenPurchases } from "@/lib/savedPurchases";
import { reconciledCost } from "@/lib/groceryPriceCoverage";
import {userApi,noStore} from "@/lib/userApi";
/** Signed-in, RLS-scoped payload; no service role or public caching. Three small statements per call. */
export async function GET(){
 const {db,user}=await userApi();
 if(!user)return Response.json({error:"Unauthorized"},{status:401,headers:noStore});
 const {data:menus,error:me}=await db.from("menus")
  .select("id,start_date,days,status,plan,budget_eur,total_cost_eur,price_data_stale,safety_check_passed")
  .eq("status","ready").order("created_at",{ascending:false}).limit(1);
 if(me)return Response.json({error:"Menu temporarily unavailable"},{status:503,headers:noStore});
 const menu=menus?.[0];
 if(!menu)return Response.json({userId:user.id,menu:null,groceries:[],stores:{}},{headers:noStore});
 const {data:groceries,error:ge}=await db.from("grocery_items")
  .select("id,ingredient_id,product_id,display_name,quantity_needed,unit,packs,cost_eur,regular_cost_eur,is_promo,checked,price_source,category,store_id")
  .eq("menu_id",menu.id).order("display_name").limit(501);
 if(ge || (groceries??[]).length>500)return Response.json({error:"Incomplete shopping list"},{status:503,headers:noStore});
 // Shop names for the "buy at" label; a failed lookup only drops the label, never the list.
 const storeIds=[...new Set((groceries??[]).map(g=>g.store_id).filter((id):id is string=>typeof id==="string"))];
 const stores:Record<string,string>={};
 if(storeIds.length){
  const {data:rows}=await db.from("stores").select("id,name").in("id",storeIds);
  for(const row of rows??[])stores[row.id as string]=row.name as string;
 }
 const list=screenPurchases(groceries??[]);
 const checkedMenu={...menu,total_cost_eur:reconciledCost(list,menu.total_cost_eur)};
 return Response.json({userId:user.id,menu:checkedMenu,groceries:list,stores},{headers:noStore});
}
