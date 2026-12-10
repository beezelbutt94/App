import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getBrochures, parseBrochure, sofiaToday } from "../lib/brochures";
import { CHAINS, STORES, evidenceLabel } from "../lib/brochure-sources";

const row = { id:"a", source_url:"https://www.lidl.bg/c/broshura/s10020060?flyx=123", valid_from:"2026-11-13",
  valid_to:"2026-11-19", description:evidenceLabel("2026-11-13","2026-11-19") };
const fromRows=(rows:unknown[])=>vi.fn(async()=>new Response(JSON.stringify(rows))) as unknown as typeof fetch;

describe("public brochures", () => {
  beforeEach(()=>{ vi.useFakeTimers({toFake:["Date"]}); vi.setSystemTime(new Date("2026-11-15T12:00:00Z")); });
  afterEach(()=>vi.useRealTimers());
  it("retains seven retailer directory links even when the editions feed is unavailable",async()=>{
    expect(CHAINS).toHaveLength(7);
    expect(STORES.metro.directory).toBe("https://www.metro.bg/oferti/broshuri");
    expect(await getBrochures((async()=>new Response("",{status:500})) as typeof fetch)).toBeNull();
  });
  it("only shows dates matching evidence on an official issue; keeps legitimate older issue links available",()=>{
    expect(parseBrochure(row,"2026-11-15")).toMatchObject({chain:"lidl",validTo:row.valid_to});
    expect(parseBrochure({...row,description:""}, "2026-11-15")).toMatchObject({validFrom:null,validTo:null});
    expect(parseBrochure({...row,valid_to:"2026-11-25"}, "2026-11-15")).toMatchObject({validFrom:null,validTo:null});
    for(const source_url of ["javascript:alert(1)","https://www.lidl.bg/","https://www.metro.bg/test-product-teaser","https://kaufland.bg/broshuri/izvinitelni-tabeli.html"])
      expect(parseBrochure({...row,source_url},"2026-11-15")).toBeNull();
    expect(parseBrochure({...row,valid_from:"2026-02-31"},"2026-11-15")).toBeNull();
  });
  it("deduplicates tracking variants and retains distinct issue IDs, preferring a checked period",async()=>{
    const result=await getBrochures(fromRows([{...row,id:"legacy",description:"",source_url:row.source_url+"&utm_medium=test"},
      row,{...row,id:"b",source_url:row.source_url.replace("123","124")}]));
    expect(result?.map(b=>b.id)).toEqual(["a","b"]);
  });
  it("identifies different stores by issue URLs and rejects malformed expiry dates", async () => {
    const second = { ...row, id: "b", source_url: "https://www.kaufland.bg/broshuri.html?catalog=dec1" };
    const editions = await getBrochures(fromRows([
      { ...row, source_label: "Kaufland" }, second, { ...row, id: "c", valid_to: "soon" },
    ]));
    expect(editions?.map(m => m.chain)).toEqual(["lidl", "kaufland"]);
    expect(parseBrochure({ ...row, valid_to: "soon" }, "2026-11-15")).toBeNull();
  });
  it("drops expired brochures on the Sofia date boundary", async()=>{
    const ok=fromRows([row]);
    vi.setSystemTime(new Date("2026-11-19T21:59:59Z"));
    expect(sofiaToday()).toBe("2026-11-19");
    expect(await getBrochures(ok)).toHaveLength(1);
    expect(ok).toHaveBeenLastCalledWith(expect.stringContaining("valid_to=gte.2026-11-19"),expect.any(Object));
    vi.setSystemTime(new Date("2026-11-19T22:00:00Z"));
    expect(sofiaToday()).toBe("2026-11-20");
    expect(await getBrochures(ok)).toEqual([]);
    expect(ok).toHaveBeenLastCalledWith(expect.stringContaining("valid_to=gte.2026-11-20"),expect.any(Object));
  });
});
