import bwipjs from "bwip-js/node";
import {userApi,noStore} from "@/lib/userApi";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {db,user}=await userApi();if(!user)return new Response("Unauthorized",{status:401,headers:noStore});const {id}=await params;
 if(!/^[0-9a-f-]{36}$/.test(id))return new Response("Not found",{status:404,headers:noStore});
 const {data,error}=await db.from("loyalty_cards").select("barcode_value,barcode_format").eq("id",id).eq("owner_id",user.id).maybeSingle();if(error||!data)return new Response("Not found",{status:404,headers:noStore});
 try{const format:Record<string,string>={QR_CODE:"qrcode",CODE_128:"code128",EAN_13:"ean13",EAN_8:"ean8"};if(!format[data.barcode_format])throw Error();const svg=bwipjs.toSVG({bcid:format[data.barcode_format],text:data.barcode_value,scale:3,height:16,paddingwidth:12,paddingheight:12,backgroundcolor:"ffffff",includetext:data.barcode_format!=="QR_CODE"});return new Response(svg,{headers:{...noStore,"Content-Type":"image/svg+xml","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; sandbox","X-Content-Type-Options":"nosniff"}})}catch{return new Response("Invalid barcode",{status:422,headers:noStore})}
}
