import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
import {HttpError} from "../src/http.js";
import {hashPairSecret,pairingCode} from "../src/pairingTokens.js";
const state=vi.hoisted(()=>({rows:[] as Record<string,any>[],actor:"owner",beforeConsume:undefined as undefined|(()=>Promise<void>),mint:vi.fn(),verify:vi.fn(),getUser:vi.fn()}));
vi.mock("../src/observability.js",()=>({reportError:vi.fn()}));
vi.mock("../src/supabase.js",()=>({
 requireUser:async()=>{if(!state.actor)throw new HttpError(401,"unauthenticated","Sign in");return{id:state.actor}},
 must:(r:any)=>{if(r.error)throw Error("DB failed");return r.data},
 signupAuth:()=>({verifyOtp:state.verify}),
 db:()=>({auth:{admin:{generateLink:state.mint,getUserById:state.getUser}},from:()=>{
  let operation="select",values:any,filters:((r:any)=>boolean)[]=[],single=false;
  const q:any={select(){return q},update(v:any){operation="update";values=v;return q},insert(v:any){operation="insert";values=v;return q},delete(){operation="delete";return q},eq(k:string,v:any){filters.push(r=>r[k]===v);return q},is(k:string,v:any){filters.push(r=>r[k]===v);return q},gt(k:string,v:any){filters.push(r=>r[k]>v);return q},gte(k:string,v:any){filters.push(r=>r[k]>=v);return q},lt(k:string,v:any){filters.push(r=>r[k]<v);return q},not(k:string,_op:string,v:any){filters.push(r=>r[k]!==v);return q},single(){single=true;return q},maybeSingle(){single=true;return q},async then(resolve:any){
   if(operation==="update"&&values?.consumed_at&&!values?.expires_at&&state.beforeConsume)await state.beforeConsume();
   let rows=state.rows.filter(r=>filters.every(f=>f(r)));
   if(operation==="insert"){const r={id:"11111111-1111-4111-8111-111111111111",claim_hash:null,consumed_at:null,approved_at:null,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+300000).toISOString(),...values};state.rows.push(r);rows=[r];}
   if(operation==="update")for(const r of rows)Object.assign(r,values);
   if(operation==="delete")state.rows=state.rows.filter(r=>!rows.includes(r));
   resolve({data:single?rows[0]??null:rows,count:rows.length,error:null});
  }};return q;
 }})
}));
import {pairDevice} from "../src/devicePairing.js";
const id="11111111-1111-4111-8111-111111111111",token="A".repeat(43),claim="B".repeat(43);
const call=(body:unknown)=>pairDevice(new Request("https://api.test/api/auth/pair",{method:"POST",body:JSON.stringify(body)}));
beforeEach(()=>{vi.stubEnv("QR_PAIRING_ENABLED","true");state.rows=[{id,owner_id:"owner",token_hash:hashPairSecret(token),claim_hash:null,approved_at:null,consumed_at:null,expires_at:new Date(Date.now()+300000).toISOString()}];state.actor="owner";state.beforeConsume=undefined;state.mint.mockReset().mockResolvedValue({data:{user:{id:"owner"},properties:{hashed_token:"otp"}},error:null});state.getUser.mockReset().mockResolvedValue({data:{user:{id:"owner",email:"owner@example.com",email_confirmed_at:"2026-01-01",factors:[]}},error:null});state.verify.mockReset().mockResolvedValue({data:{session:{user:{id:"owner"},access_token:"access",refresh_token:"refresh"}},error:null});});
afterEach(()=>vi.unstubAllEnvs());
describe("device binding authorization boundary",()=>{
 it("fails closed before staged activation",async()=>{vi.stubEnv("QR_PAIRING_ENABLED","false");expect((await call({action:"create"})).status).toBe(503);expect(state.mint).not.toHaveBeenCalled()});
 it("does not issue a session from scanning alone",async()=>{expect((await call({action:"claim",id,token,claim,device_name:"Android"})).status).toBe(200);expect((await call({action:"exchange",id,claim})).status).toBe(202);expect(state.mint).not.toHaveBeenCalled()});
 it("rejects a different account and wrong comparison codes",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});state.actor="intruder";expect((await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))})).status).toBe(410);state.actor="owner";const code=pairingCode(hashPairSecret(claim));expect((await call({action:"approve",id,code:code==="000000"?"000001":"000000"})).status).toBe(409);expect(state.mint).not.toHaveBeenCalled()});
 it("rejects a stolen id without both capabilities",async()=>{expect((await call({action:"claim",id,token:"C".repeat(43),claim,device_name:"Android"})).status).toBe(410);expect((await call({action:"exchange",id,claim})).status).toBe(410)});
 it("issues exactly one device session after owner approval",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))});state.actor="";const responses=await Promise.all([call({action:"exchange",id,claim}),call({action:"exchange",id,claim})]);expect(responses.map(r=>r.status).sort()).toEqual([200,410]);expect(state.mint).toHaveBeenCalledTimes(1);expect(state.verify).toHaveBeenCalledWith({token_hash:"otp",type:"magiclink"});expect(state.rows[0]?.consumed_at).toBeTruthy()});
 it("rejects expired and cancelled challenges",async()=>{state.rows[0]!.expires_at=new Date(Date.now()-1000).toISOString();expect((await call({action:"claim",id,token,claim,device_name:"Android"})).status).toBe(410);expect(state.mint).not.toHaveBeenCalled()});
 it("honors owner cancellation even when an earlier exchange request is racing",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))});state.beforeConsume=async()=>{state.beforeConsume=undefined;await new Promise(resolve=>setTimeout(resolve,15));expect((await call({action:"cancel",id})).status).toBe(200)};expect((await call({action:"exchange",id,claim})).status).toBe(410);expect(state.mint).not.toHaveBeenCalled()});
 it("tells the owner the phone used the approval instead of reporting it expired",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))});state.actor="";expect((await call({action:"exchange",id,claim})).status).toBe(200);state.actor="owner";const status=await call({action:"status",id});expect(status.status).toBe(200);expect(await status.json()).toMatchObject({status:"exchanged",device_name:"Android"});expect((await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))})).status).toBe(410);expect((await call({action:"cancel",id})).status).toBe(410)});
 it("still reports a cancelled approval as expired",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))});expect((await call({action:"cancel",id})).status).toBe(200);expect((await call({action:"status",id})).status).toBe(410)});
 it("does not reveal another owner's exchanged pairing",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))});state.actor="";await call({action:"exchange",id,claim});state.actor="intruder";expect((await call({action:"status",id})).status).toBe(410)});
 it("does not bypass an existing MFA requirement",async()=>{await call({action:"claim",id,token,claim,device_name:"Android"});await call({action:"approve",id,code:pairingCode(hashPairSecret(claim))});state.getUser.mockResolvedValue({data:{user:{id:"owner",email:"owner@example.com",email_confirmed_at:"2026-01-01",factors:[{status:"verified"}]}},error:null});expect((await call({action:"exchange",id,claim})).status).toBe(403);expect(state.mint).not.toHaveBeenCalled()});
});
