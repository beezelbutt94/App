import { beforeEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({source:"baseline", saved:1.1, fetchTotal:1.1}));
vi.mock("@/lib/userApi", async (original) => ({
  ...await original<typeof import("../lib/userApi")>(),
  userApi: async () => ({user:{id:"owner"},db:{
    auth:{getSession:async()=>({data:{session:{access_token:"local"}}})},
    from:()=>({select:()=>({eq:()=>({limit:async()=>({error:null,data:[{price_source:fixture.source,cost_eur:fixture.saved}]})})})}),
  }}),
}));
import { POST as endpoint } from "../app/(bg)/app/api/swap/route";
beforeEach(() => {fixture.source="baseline";fixture.saved=1.1;fixture.fetchTotal=1.1;});
it.each([["baseline",1.1,1.1,true],["kzp_open_data",1.1,1.1,false],["unknown",1.1,null,false],["scraper",99,null,false]])(
  "checks the saved amount against %s lines at %s", async (source,value,total,estimated) => {
    fixture.source=String(source);fixture.saved=Number(value);
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json({recipe:{name:"Гъби"},swaps_left:2,total_cost_eur:fixture.fetchTotal})));
    try {
      const r=await endpoint(new Request("http://localhost/app/api/swap",{method:"POST",headers:{origin:"http://localhost","content-type":"application/json"},
        body:JSON.stringify({menu_id:"00000000-0000-4000-8000-000000000005",day:0,meal_index:0,reason:"dislike_taste",action:"confirm",digest:"1".repeat(64)})}));
      expect(r.status).toBe(200);expect(await r.json()).toMatchObject({name:"Гъби",total_cost_eur:total,estimated});
    } finally {vi.unstubAllGlobals();}
  });
