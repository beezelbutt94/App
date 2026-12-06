vi.mock('@/lib/config', () => ({ API_BASE_URL: "https://qa.invalid" }));
import {describe,it,expect,vi,beforeEach} from 'vitest';
const m=vi.hoisted(()=>({getUser:vi.fn(),getSession:vi.fn(),fetch:vi.fn()}));
vi.mock('@/lib/supabase',()=>({sessionClient:async()=>({auth:{getUser:m.getUser,getSession:m.getSession}})}));
import {POST} from '../app/(bg)/app/api/generate/route';
import {POST as swap} from '../app/(bg)/app/api/swap/route';
const request=(origin='https://koshiyam.app')=>new Request('https://koshiyam.app/app/api/generate',{method:'POST',headers:{origin,"x-koshiyam-user":"own"}});
beforeEach(()=>{m.getUser.mockResolvedValue({data:{user:{id:'own'}},error:null});m.getSession.mockResolvedValue({data:{session:{access_token:'session-proof'}}});m.fetch.mockReset();vi.stubGlobal('fetch',m.fetch)});
describe('web generation entrypoint',()=>{
 it('rejects cross-origin requests before contacting backend',async()=>{expect((await POST(request('https://evil.test'))).status).toBe(403);expect(m.fetch).not.toHaveBeenCalled()});
 it('requires a verified web session',async()=>{m.getUser.mockResolvedValue({data:{user:null},error:{}});expect((await POST(request())).status).toBe(401);expect(m.fetch).not.toHaveBeenCalled()});
 it('starts asynchronous generation through the existing allowance-enforcing API',async()=>{m.fetch.mockResolvedValue(Response.json({menu_id:'menu-1',status:'generating'},{status:202}));const r=await POST(request());expect(r.status).toBe(202);expect(await r.json()).toEqual({menu_id:'menu-1',status:'generating'});expect(m.fetch).toHaveBeenCalledWith('https://qa.invalid/api/plan/generate',expect.objectContaining({body:'{}',redirect:'error',headers:expect.objectContaining({Authorization:'Bearer session-proof','x-koshiyam-user':'own'})}));});
 it('preserves the exhausted-free-menu response without leaking backend details',async()=>{m.fetch.mockResolvedValue(Response.json({error:{message:'private server details'}},{status:402}));const r=await POST(request());expect(r.status).toBe(402);expect(await r.text()).not.toContain('private server details')});
 it('explains unverified packages without asking users to remove a restriction or subscribe',async()=>{m.fetch.mockResolvedValue(Response.json({error:{code:'unverified_product_labels',message:'private'}},{status:409}));const r=await POST(request());expect(r.status).toBe(409);const b=await r.json();expect(b.error).toContain('проверени етикети');expect(b.error).not.toContain('private');});
 it('shows the same label hold on a book swap',async()=>{m.fetch.mockResolvedValue(Response.json({error:{code:'unverified_product_labels',message:'private'}},{status:409}));const id='55555555-5555-4555-8555-555555555555';const r=await swap(new Request('https://koshiyam.app/app/api/swap',{method:'POST',headers:{origin:'https://koshiyam.app','x-koshiyam-user':'own'},body:JSON.stringify({menu_id:id,day:0,meal_index:0,reason:'dislike_taste',source:'book',draft_id:id})}));expect(r.status).toBe(409);expect(await r.text()).toContain('проверени етикети');});
 it('does not claim success when upstream times out',async()=>{m.fetch.mockRejectedValue(Error('timeout'));expect((await POST(request())).status).toBe(503)});
});

it.each(["share_reward_available", "allowance_exhausted"])("retains the allowance code %s", async code => {
  m.fetch.mockResolvedValue(Response.json({ error: { code, message: "private" } }, { status: 402 }));
  const req = request();
  req.headers.set("x-menu-request", "99999999-9999-4999-9999-999999999999");
  req.headers.set("x-menu-shared", "yes");
  req.headers.set("x-menu-admin", "yes");
  const r = await POST(req);
  expect(r.status).toBe(402);
  expect(await r.json()).toMatchObject({ code, error: expect.not.stringContaining("private") });
  expect(m.fetch.mock.calls[0]![1].headers).toEqual({
    "x-koshiyam-user": "own", Authorization: "Bearer session-proof", "Content-Type": "application/json",
    "x-menu-request": req.headers.get("x-menu-request"), "x-menu-shared": "yes",
  });
});

it("rejects malformed retry keys before generation", async () => {
  const req = request();
  req.headers.set("x-menu-request", "invalid");
  expect((await POST(req)).status).toBe(400);
  expect(m.fetch).not.toHaveBeenCalled();
});
