import bwipjs from "bwip-js/node";
import { noStore, userApi } from "@/lib/userApi";
import { offlineWalletEnabled } from "@/lib/offlineWalletFlag";

const format:Record<string,string> = {QR_CODE:"qrcode",CODE_128:"code128",EAN_13:"ean13",EAN_8:"ean8"};
const headers = {
  ...noStore, "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "X-Content-Type-Options":"nosniff",
};

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  const {db,user}=await userApi();
  if (!user) return new Response("Unauthorized",{status:401,headers:noStore});
  const {id}=await params;
  const offline=new URL(request.url).searchParams.get("offline")==="1";
  if (!/^[0-9a-f-]{36}$/.test(id) || (offline && !offlineWalletEnabled()))
    return new Response("Not found",{status:404,headers:noStore});
  if (offline && request.headers.get("X-Wallet-Owner")!==user.id)
    return new Response("Account changed",{status:409,headers:noStore});
  const {data,error}=await db.from("loyalty_cards").select("barcode_value,barcode_format")
    .eq("id",id).eq("owner_id",user.id).maybeSingle();
  if (error||!data) return new Response("Not found",{status:404,headers:noStore});
  try {
    if (!Object.hasOwn(format,data.barcode_format)) throw Error();
    const options={bcid:format[data.barcode_format],text:data.barcode_value,scale:3,height:16,
      paddingwidth:12,paddingheight:12,backgroundcolor:"ffffff",includetext:!offline&&data.barcode_format!=="QR_CODE"};
    if (offline) {
      const png=await bwipjs.toBuffer(options);
      return new Response(new Uint8Array(png),{headers:{...headers,"Content-Type":"image/png"}});
    }
    return new Response(bwipjs.toSVG(options),{headers:{...headers,"Content-Type":"image/svg+xml"}});
  } catch { return new Response("Invalid barcode",{status:422,headers:noStore}); }
}
