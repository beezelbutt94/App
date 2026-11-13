import {describe,it,expect,vi,beforeEach} from "vitest";
const m=vi.hoisted(()=>({user:vi.fn(),select:vi.fn(),eq:vi.fn(),result:vi.fn()}));
vi.mock("@/lib/supabase",()=>({sessionClient:async()=>({auth:{getUser:m.user},from:()=>({select:m.select})})}));
import {GET} from "../app/(bg)/app/api/generation-status/route";
const id="11111111-1111-4111-8111-111111111111";
beforeEach(()=>{vi.clearAllMocks();m.user.mockResolvedValue({data:{user:{id:"own"}},error:null});m.select.mockReturnValue({eq:m.eq});m.eq.mockReturnValue({maybeSingle:m.result});m.result.mockResolvedValue({data:{status:"ready"},error:null})});
describe("bounded generation progress",()=>{
 it("polls only the status through signed-in RLS, not full plans",async()=>{const r=await GET(new Request(`https://koshiyam.app/app/api/generation-status?id=${id}`));expect(await r.json()).toEqual({status:"ready"});expect(m.select).toHaveBeenCalledWith("status");expect(r.headers.get("cache-control")).toBe("no-store")});
 it("requires authentication",async()=>{m.user.mockResolvedValue({data:{user:null},error:null});expect((await GET(new Request(`https://koshiyam.app/app/api/generation-status?id=${id}`))).status).toBe(401);expect(m.select).not.toHaveBeenCalled()});
 it("does not reveal an inaccessible menu",async()=>{m.result.mockResolvedValue({data:null,error:null});expect((await GET(new Request(`https://koshiyam.app/app/api/generation-status?id=${id}`))).status).toBe(404)});
 it("rejects malformed ids before querying",async()=>{expect((await GET(new Request("https://koshiyam.app/app/api/generation-status?id=other"))).status).toBe(400);expect(m.select).not.toHaveBeenCalled()});
});
