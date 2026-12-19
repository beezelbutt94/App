import { beforeEach, expect, it, vi } from "vitest";
import { prefs } from "./fixtures.js";
const m=vi.hoisted(()=>({db:vi.fn(),prefs:vi.fn(),wait:vi.fn()}));
vi.mock("../src/supabase.js",()=>({db:m.db,must:(v:{data:unknown})=>v.data,requireUser:async()=>({id:"owner"})}));
vi.mock("../src/planner/data.js",async importOriginal=>({...await importOriginal<typeof import("../src/planner/data.js")>(),loadPreferences:m.prefs}));
vi.mock("../src/householdAccess.js",()=>({householdOwnerOf:async()=>null}));
vi.mock("@vercel/functions",()=>({waitUntil:m.wait}));
import {POST as generate} from "../api/plan/generate.js";
import {POST as swap} from "../api/menus/swap.js";
import { swapMeal } from "../src/planner/swap.js";
const id="88888888-5999-4333-8111-888888888888";
const req=(data:unknown)=>new Request("https://example.test/",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
beforeEach(()=>vi.resetAllMocks());
it.each(["milk","mixed household"])("refuses generation and both swap forms before menu or quota writes for %s",async which=>{
  m.prefs.mockResolvedValue(which==="milk"?prefs({allergies:["milk"]}):prefs({dietGroups:[{diet:"gluten_free",adults:1,children:0}]}));
  for (const [fn,body] of [[generate,{}],[swap,{menu_id:id,day:0,meal_index:0,reason:"dislike_taste"}],
    [swap,{menu_id:id,day:0,meal_index:0,reason:"dislike_taste",source:"book",draft_id:id}]] as const) {
    const res=await fn(req(body));expect(res.status).toBe(409);expect(await res.json()).toMatchObject({error:{code:"unverified_product_labels",message:expect.stringContaining("етикети")}});
  }
  expect(m.db).not.toHaveBeenCalled();expect(m.wait).not.toHaveBeenCalled();
});
it("never loads leftovers, AI or book contents for an old menu without label evidence",async()=>{
  m.prefs.mockResolvedValue(prefs({allergies:["eggs"],locale:"en"}));
  const read:any={select:()=>read,eq:()=>read,maybeSingle:async()=>({data:{status:"ready",plan:{recipes:[],days:[]}}})};
  const from=vi.fn(()=>read);m.db.mockReturnValue({from});
  await expect(swapMeal({userId:"owner",menuId:id,day:0,mealIndex:0,reason:"dislike_taste",today:"2026-12-03"})).rejects.toMatchObject({code:"unverified_product_labels",message:expect.stringContaining("pack labels")});
  expect(from.mock.calls).toEqual([["menus"]]);
});
