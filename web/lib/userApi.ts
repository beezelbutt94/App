import { sessionClient } from "@/lib/supabase";
export const noStore = {"Cache-Control":"no-store"};
/** Sent when a session ends: the browser drops this site's IndexedDB (the encrypted offline menu and its key),
 * storage and service worker, even where the sign-out page's own script did not run. */
export const CLEAR_DEVICE_DATA = {"Clear-Site-Data":"\"storage\""};
export function sameOrigin(request:Request) {return request.headers.get("origin")===new URL(request.url).origin;}
export async function userApi() {
 const db=await sessionClient();const {data:{user},error}=await db.auth.getUser();
 return {db,user:error?null:user};
}
export async function limitedJson(request:Request) {
 const reader=request.body?.getReader();if(!reader)throw Error("Липсва заявка.");
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Error("Заявката е твърде голяма.");}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;
}
