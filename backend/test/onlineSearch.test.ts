import { describe, expect, it } from "vitest";
import { buildQuery, pickResults, priceFrom, searchOnline } from "../src/onlineSearch.js";

const RAW = [
  { url: "https://www.lidl.bg/p/pilos-krave-maslo/p10012345", title: "PILOS Краве масло", snippet: "Краве масло - 1.69 € (30.10.2026) Пакет 200 грама" },
  { url: "https://gotvi.lidl.bg/recepti/maslo", title: "Краве масло - Любими рецепти", snippet: "Бешамел 35 min" },
  { url: "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html", title: "Всички оферти", snippet: "Parmareggio Масло 200 г 2,29 €" },
  { url: "https://www.kaufland.bg/recepti/maslo.html", title: "Как се прави масло?", snippet: "Маслото се прави чрез разбиване" },
  { url: "https://www.lidl.bg/p/pilos-krave-maslo/p10012345", title: "дубликат", snippet: "" },
  { url: "https://example.com/maslo", title: "Друг сайт", snippet: "1.00 €" },
];

describe("online search", () => {
  it("limits the search to the chains' sites", () => {
    expect(buildQuery("краве масло", ["lidl", "kaufland"])).toBe("краве масло site:lidl.bg OR site:kaufland.bg");
  });

  it("reads euro and leva prices from snippets", () => {
    expect(priceFrom("Краве масло - 1.69 € (30.10.2026)")).toBe(1.69);
    expect(priceFrom("Масло 200 г 2,29 €")).toBe(2.29);
    expect(priceFrom("само 3,99 лв.")).toBe(2.04);
    expect(priceFrom("Маслото се прави чрез разбиване")).toBeNull();
  });

  it("keeps shop pages of the user's chains, priced ones first, once each", () => {
    const results = pickResults(RAW, ["lidl", "kaufland"]);
    expect(results.map((r) => [r.chain, r.price_eur])).toEqual([["lidl", 1.69], ["kaufland", 2.29], ["kaufland", null]]);
    expect(pickResults(RAW, ["billa"])).toEqual([]);
  });

  it("calls TinyFish Search with the key and fails cleanly when it is down", async () => {
    process.env.TINYFISH_API_KEY = "test-key";
    let seen = "";
    const ok = (async (url: string, init?: RequestInit) => {
      seen = `${url} ${(init?.headers as Record<string, string>)["X-API-Key"]}`;
      return new Response(JSON.stringify({ results: RAW }), { status: 200 });
    }) as unknown as typeof fetch;
    const results = await searchOnline("масло", ["lidl"], ok);
    expect(results).toHaveLength(1);
    expect(seen).toContain("site%3Alidl.bg");
    expect(seen.endsWith(" test-key")).toBe(true);
    const down = (async () => new Response("", { status: 502 })) as unknown as typeof fetch;
    await expect(searchOnline("масло", ["lidl"], down)).rejects.toMatchObject({ status: 503, code: "search_unavailable" });
    delete process.env.TINYFISH_API_KEY;
    await expect(searchOnline("масло", ["lidl"], ok)).rejects.toMatchObject({ code: "search_unavailable" });
  });
});
