vi.mock("@vercel/oidc",()=>({getVercelOidcToken:async()=>"deployment-proof"}));
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
vi.mock('@/lib/config',()=>({get API_BASE_URL(){return process.env.API_BASE_URL ?? 'https://api.koshiyam.app'}}));
const m=vi.hoisted(()=>({getUser:vi.fn(),getSession:vi.fn(),fetch:vi.fn()}));
vi.mock('@/lib/supabase',()=>({sessionClient:async()=>({auth:{getUser:m.getUser,getSession:m.getSession}})}));
import {POST} from '../app/(bg)/app/api/generate/route';
const request=(origin='https://koshiyam.app')=>new Request('https://koshiyam.app/app/api/generate',{method:'POST',headers:{origin}});
afterEach(()=>vi.unstubAllEnvs());
beforeEach(()=>{vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('API_BASE_URL','https://preview-api.example.test');m.getUser.mockResolvedValue({data:{user:{id:'own'}},error:null});m.getSession.mockResolvedValue({data:{session:{access_token:'session-proof'}}});m.fetch.mockReset();vi.stubGlobal('fetch',m.fetch)});
describe('web generation entrypoint',()=>{
 it('authenticates the service hop while preserving the user session and rejecting redirects',async()=>{
  vi.stubEnv('API_BASE_URL','https://qa-api.vercel.app'); vi.stubEnv('PREVIEW_API_TRUSTED_ORIGIN','https://qa-api.vercel.app');
  m.fetch.mockResolvedValue(Response.json({menu_id:'menu-1'},{status:202}));
  expect((await POST(request())).status).toBe(202);
  expect(m.fetch).toHaveBeenCalledWith('https://qa-api.vercel.app/api/plan/generate',expect.objectContaining({redirect:'error',headers:expect.objectContaining({Authorization:'Bearer session-proof','x-vercel-trusted-oidc-idp-token':'deployment-proof'})}));
 });
 it('rejects cross-origin requests before contacting backend',async()=>{expect((await POST(request('https://evil.test'))).status).toBe(403);expect(m.fetch).not.toHaveBeenCalled()});
 it('requires a verified web session',async()=>{m.getUser.mockResolvedValue({data:{user:null},error:{}});expect((await POST(request())).status).toBe(401);expect(m.fetch).not.toHaveBeenCalled()});
 it.each([undefined,'https://api.koshiyam.app','http://preview-api.example.test'])('blocks unsafe preview configuration %s', async (base) => {
  vi.stubEnv('API_BASE_URL',base);
  expect((await POST(request())).status).toBe(503);
  expect(m.fetch).not.toHaveBeenCalled();
 });
 it('starts asynchronous generation through the existing allowance-enforcing API',async()=>{m.fetch.mockResolvedValue(Response.json({menu_id:'menu-1',status:'generating'},{status:202}));const r=await POST(request());expect(r.status).toBe(202);expect(await r.json()).toEqual({menu_id:'menu-1',status:'generating'});expect(m.fetch).toHaveBeenCalledWith('https://preview-api.example.test/api/plan/generate',expect.objectContaining({body:'{}',headers:expect.objectContaining({Authorization:'Bearer session-proof'})}));});
 it('preserves the exhausted-free-menu response without leaking backend details',async()=>{m.fetch.mockResolvedValue(Response.json({error:{message:'private server details'}},{status:402}));const r=await POST(request());expect(r.status).toBe(402);expect(await r.text()).not.toContain('private server details')});
 it('does not claim success when upstream times out',async()=>{m.fetch.mockRejectedValue(Error('timeout'));expect((await POST(request())).status).toBe(503)});
});
