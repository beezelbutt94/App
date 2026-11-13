import { describe, expect, it } from "vitest";
import { getBrochures, parseBrochure } from "../lib/brochures";

const row = { id: "a", title: "Брошура Lidl: 13.11 – 19.11", source_label: "Lidl (официален сайт)", source_url: "https://www.lidl.bg/c/broshura/s10020060", valid_from: "2026-11-13", valid_to: "2026-11-19" };

describe("brochures tab", () => {
  it("keeps current, well-formed brochures with safe links", () => {
    expect(parseBrochure(row, "2026-11-15")).toMatchObject({ store: "Lidl", url: row.source_url });
    expect(parseBrochure(row, "2026-11-20")).toBeNull();
    expect(parseBrochure({ ...row, source_url: "javascript:alert(1)" }, "2026-11-15")).toBeNull();
    expect(parseBrochure({ ...row, valid_to: "soon" }, "2026-11-15")).toBeNull();
  });
  it("groups by store and reports an unreachable database as null", async () => {
    const ok = (async () => new Response(JSON.stringify([row, { ...row, id: "b", source_label: "Kaufland (официален сайт)" }, { ...row, id: "c", valid_to: "2000-01-01" }]))) as unknown as typeof fetch;
    const groups = await getBrochures(ok);
    expect(groups?.map((g) => g.store)).toEqual(["Kaufland", "Lidl"]);
    expect(await getBrochures((async () => new Response("x", { status: 500 })) as unknown as typeof fetch)).toBeNull();
  });
});
