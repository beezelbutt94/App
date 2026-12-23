/** Short-lived, one-time account binding. QR is not a session; approval on the signed-in web app is mandatory. */
import {z} from "zod";
import {handle,json,readJson,HttpError} from "./http.js";
import {db,must,requireUser,signupAuth} from "./supabase.js";
import {hashPairSecret,newPairSecret,pairingCode} from "./pairingTokens.js";
const Secret=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const Body=z.discriminatedUnion("action",[
 z.object({action:z.literal("create")}),
 z.object({action:z.literal("status"),id:z.string().uuid()}),
 z.object({action:z.literal("approve"),id:z.string().uuid(),code:z.string().regex(/^\d{6}$/)}),
 z.object({action:z.literal("cancel"),id:z.string().uuid()}),
 z.object({action:z.literal("claim"),id:z.string().uuid(),token:Secret,claim:Secret,device_name:z.string().min(1).max(80)}),
 z.object({action:z.literal("exchange"),id:z.string().uuid(),claim:Secret}),
]);
export const pairDevice=handle(async(request)=>{
 if(process.env.QR_PAIRING_ENABLED!=="true")throw new HttpError(503,"pairing_not_ready","QR binding is not available yet. Please try later.");
 const body=await readJson(request,Body);const admin=db();const now=new Date().toISOString();
 if(body.action==="create"){
  const user=await requireUser(request);
  const count=await admin.from("device_pairings").select("id",{count:"exact",head:true}).eq("owner_id",user.id).gte("created_at",new Date(Date.now()-3600000).toISOString());
  if(count.error)throw new HttpError(503,"pairing_not_ready","QR binding is temporarily unavailable.");
  if((count.count??0)>=10)throw new HttpError(429,"pairing_limit","Too many pairing requests. Try again in an hour.");
  // Keep at most a day's pairing evidence; no permanent session or QR token is stored here.
  must(await admin.from("device_pairings").delete().eq("owner_id",user.id).lt("expires_at",new Date(Date.now()-86400000).toISOString()),"prune own pairing challenges");
  const token=newPairSecret();const row=must(await admin.from("device_pairings").insert({owner_id:user.id,token_hash:hashPairSecret(token)}).select("id,expires_at").single(),"create pairing");
  if(!row)throw new HttpError(503,"pairing_failed","Try again later.");
  return json({id:row.id,expires_at:row.expires_at,qr:`koshiyam://pair#${row.id}.${token}`},201);
 }
 if(body.action==="claim"){
  const claimHash=hashPairSecret(body.claim);
  const row=must(await admin.from("device_pairings").update({claim_hash:claimHash,device_name:body.device_name}).eq("id",body.id).eq("token_hash",hashPairSecret(body.token)).is("claim_hash",null).is("consumed_at",null).gt("expires_at",now).select("id").maybeSingle(),"claim pairing");
  if(!row)throw new HttpError(410,"pairing_expired","QR code expired or already scanned. Generate a new one.");
  return json({status:"awaiting_approval",code:pairingCode(claimHash)});
 }
 if(body.action==="exchange"){
  const claimHash=hashPairSecret(body.claim);
  const row=must(await admin.from("device_pairings").select("owner_id,approved_at,consumed_at").eq("id",body.id).eq("claim_hash",claimHash).gt("expires_at",now).maybeSingle(),"read pairing");
  if(!row||row.consumed_at)throw new HttpError(410,"pairing_expired","Pairing expired. Scan a new QR code.");
  if(!row.approved_at)return json({status:"awaiting_approval"},202);
  // Atomic single-use guard: concurrent requests can never mint two device sessions.
  const consumed=must(await admin.from("device_pairings").update({consumed_at:now}).eq("id",body.id).eq("claim_hash",claimHash).is("consumed_at",null).not("approved_at","is",null).gt("expires_at",now).select("owner_id").maybeSingle(),"consume pairing");
  if(!consumed)throw new HttpError(410,"pairing_expired","Pairing already used.");
  const account=await admin.auth.admin.getUserById(consumed.owner_id);
  const user=account.data.user;
  if(account.error||!user?.email||!user.email_confirmed_at||user.factors?.some(f=>f.status==="verified"))throw new HttpError(403,"pairing_account_unavailable","Account requires another verification method.");
  const link=await admin.auth.admin.generateLink({type:"magiclink",email:user.email});
  if(link.error||link.data.user?.id!==user.id||!link.data.properties?.hashed_token)throw new HttpError(503,"pairing_failed","Generate a new QR code and try again.");
  // Isolated anonymous Auth client: never mutate the singleton administrative client's session.
  const verified=await signupAuth().verifyOtp({token_hash:link.data.properties.hashed_token,type:"magiclink"});
  const session=verified.data.session;
  if(verified.error||!session||session.user.id!==user.id)throw new HttpError(503,"pairing_failed","Generate a new QR code and try again.");
  return json({status:"paired",access_token:session.access_token,refresh_token:session.refresh_token});
 }
 const user=await requireUser(request);
 const row=must(await admin.from("device_pairings").select("id,claim_hash,device_name,approved_at,consumed_at,expires_at").eq("id",body.id).eq("owner_id",user.id).maybeSingle(),"own pairing");
 // The phone exchanged the approval: exchange consumes before its expiry, cancel sets consumed_at=expires_at. Report it
 // (the web stops polling) instead of an "expired" error; whether a session followed is shown on the phone.
 if(body.action==="status"&&row?.approved_at&&row.consumed_at&&Date.parse(row.consumed_at)<Date.parse(row.expires_at))
  return json({status:"exchanged",device_name:row.device_name,code:null,expires_at:row.expires_at});
 if(!row||row.consumed_at||row.expires_at<=now)throw new HttpError(410,"pairing_expired","Generate a new QR code.");
 if(body.action==="cancel"){
  must(await admin.from("device_pairings").update({expires_at:now,consumed_at:now}).eq("id",body.id).eq("owner_id",user.id),"cancel pairing");return json({cancelled:true});
 }
 if(body.action==="approve"){
  if(!row.claim_hash||pairingCode(row.claim_hash)!==body.code)throw new HttpError(409,"pairing_code_mismatch","Codes do not match. Cancel and scan again.");
  must(await admin.from("device_pairings").update({approved_at:now}).eq("id",body.id).eq("owner_id",user.id).eq("claim_hash",row.claim_hash).is("consumed_at",null).gt("expires_at",now),"approve pairing");
 }
 return json({status:row.approved_at||body.action==="approve"?"approved":row.claim_hash?"awaiting_approval":"awaiting_scan",device_name:row.device_name,code:row.claim_hash?pairingCode(row.claim_hash):null,expires_at:row.expires_at});
});
