import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/config",()=>({get API_BASE_URL(){return process.env.API_BASE_URL!;}}));
const m=vi.hoisted(()=>({fetch:vi.fn(),getUser:vi.fn(),getSession:vi.fn()}));
vi.mock("@/lib/supabase",()=>({sessionClient:async()=>({auth:{getUser:m.getUser,getSession:m.getSession}})}));
import { POST } from "../app/(bg)/app/api/pair/route";
const request=(origin="https://web-preview.vercel.app")=>new Request("https://web-preview.vercel.app/app/api/pair",{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify({action:"status"})});
beforeEach(()=>{vi.stubEnv("VERCEL_ENV","preview");vi.stubEnv("API_BASE_URL","https://qa-api.vercel.app");m.getUser.mockResolvedValue({data:{user:{id:"own"}}});m.getSession.mockResolvedValue({data:{session:{access_token:"user-proof"}}});m.fetch.mockReset().mockResolvedValue(Response.json({status:"pending"}));vi.stubGlobal("fetch",m.fetch);});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("pairing API isolation",()=>{
 it("uses the configured QA API with the signed-in user's token and rejects redirects",async()=>{
  expect((await POST(request())).status).toBe(200);
  expect(m.fetch).toHaveBeenCalledWith("https://qa-api.vercel.app/api/auth/pair",expect.objectContaining({redirect:"error",headers:expect.objectContaining({Authorization:"Bearer user-proof"})}));
 });
 it("rejects foreign origins without forwarding credentials",async()=>{expect((await POST(request("https://evil.example"))).status).toBe(403);expect(m.fetch).not.toHaveBeenCalled();});
 it("requires a verified web user",async()=>{m.getUser.mockResolvedValue({data:{user:null}});expect((await POST(request())).status).toBe(401);expect(m.fetch).not.toHaveBeenCalled();});
});
