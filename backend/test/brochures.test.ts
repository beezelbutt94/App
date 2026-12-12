import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { directoryIssues, readRetailHtml, parseValidity, pickBrochures } from "../src/brochures.js";
import { issueLink, STORES } from "../src/brochure-sources.js";

describe("real issue identification", () => {
  it("uses the same source rules in the two independently built projects", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(read("../src/brochure-sources.ts")).toBe(read("../../web/lib/brochure-sources.ts"));
  });
  it("keeps all directories accessible without assigning them edition dates", () => {
    for (const store of Object.values(STORES)) expect(issueLink(store.directory)).toBeNull();
    expect(STORES.tmarket.directory).toBe("https://tmarket.bg/#brochure");
  });
  it.each([
    "https://kaufland.bg/broshuri/izvinitelni-tabeli.html",
    "https://www.kaufland.bg/asortiment/oshte-ot-asortimenta/namalyavame-tsenite.html",
    "https://www.metro.bg/test-product-teaser", "https://www.lidl.bg/",
    "https://www.lidl.bg/p/kafe?flyx=193", "https://lidl.bg.evil.example/c/broshura/s10020060?flyx=123",
    "http://www.cba.bg/brochures_view.php?id=51", "https://user@www.cba.bg/brochures_view.php?id=51",
    "https://www.cba.bg:123/brochures_view.php?id=51",
  ])("excludes %s", url => expect(issueLink(url)).toBeNull());
  it.each([
    ["lidl","https://www.lidl.bg/c/broshura/s10020060?flyx=019e88c3-d0e7-7e7f-9951-16a0a490886b"],
    ["lidl","https://www.lidl.bg/l/bg/broshura/30-11-06-12/ar/0"],
    ["kaufland","https://leaflets.kaufland.com/bg-BG/BG_bg_KDZ_1000_BG49-LFT/ar/1000"],
    ["kaufland","https://www.kaufland.bg/broshuri.html?catalog=sobstveni-marki"],
    ["billa","https://www.billa.bg/promocii/sedmichna-broshura"],
    ["billa","https://www.billa.bg/katalog-svetli-i-uyutni-praznitsi"],
    ["fantastico","https://www.fantastico.bg/special-offers/ssb/fantastiko-broshura03.12.2026"],
    ["cba","https://www.cba.bg/brochures_view.php?id=51"],
    ["metro","https://catalogues.metro.bg/htme2611-12/"],
  ])("preserves %s retailer issue %s", (chain,url) => expect(issueLink(url)).toMatchObject({chain,url}));
  it("extracts issue links from directory anchors and preserves issue parameters", () => {
    expect(directoryIssues('<a href="/brochures_view.php?id=50&amp;utm_source=test">a</a><a href="/brochures_view.php?id=51">b</a><a href="/brochures.php">directory</a><a href="https://elsewhere.test/">other</a>', STORES.cba.directory, "cba").map(i => i.url)).toEqual([
      "https://www.cba.bg/brochures_view.php?id=50", "https://www.cba.bg/brochures_view.php?id=51",
    ]);
  });
});

describe("printed dates on a single issue", () => {
  it.each([
    ["13.11 - 19.11.2026", "2026-11-13", "2026-11-19"],
    ["13.11.2026 г. до 19.11.2026 г.", "2026-11-13", "2026-11-19"],
    ["29.12 - 04.01.2027", "2026-12-29", "2027-01-04"],
    ["29.12.2026 - 04.01.", "2026-12-29", "2027-01-04"],
    ["1 ноември - 31 декември 2026", "2026-11-01", "2026-12-31"],
  ])("reads %s", (label,validFrom,validTo) => expect(parseValidity(label)).toEqual({validFrom,validTo}));
  it.each(["31.02 - 05.03.2026","Нова брошура всяка седмица","от 13.11. до 19.11.","13.11 - 19.11.2026 и 20.11 - 26.11.2026"])("skips missing or ambiguous evidence %s", text => expect(parseValidity(text)).toBeNull());
  it("never guesses the year of a window around New Year", () => {
    // Read on 30 December or on 2 January, "29.12 - 04.01" fits two different years: with no printed year it is not dated.
    expect(parseValidity("29.12 - 04.01")).toBeNull();
    expect(parseValidity("22.12 - 28.12")).toBeNull();
    // One printed year, on either end, is enough and carries across New Year.
    expect(parseValidity("29.12.2026 - 04.01")).toEqual({ validFrom: "2026-12-29", validTo: "2027-01-04" });
    expect(parseValidity("29.12 - 04.01.2027")).toEqual({ validFrom: "2026-12-29", validTo: "2027-01-04" });
    const issue = "https://www.lidl.bg/c/broshura/s10020060?flyx=019e88c3-d0e7-7e7f-9951-16a0a490886b";
    expect(pickBrochures([{ url: issue, pageText: "Брошура 29.12 - 04.01" }], "lidl", "2026-12-30")).toEqual([]);
    expect(pickBrochures([{ url: issue, pageText: "Брошура 29.12.2026 - 04.01" }], "lidl", "2026-12-30"))
      .toEqual([expect.objectContaining({ url: issue, validFrom: "2026-12-29", validTo: "2027-01-04" })]);
  });
  it("requires the retailer issue page and a current period and preserves different editions", () => {
    const issue="https://www.cba.bg/brochures_view.php?id=";
    const h=(url:string,pageText="13.11 - 19.11.2026")=>({url,pageText});
    const rows=pickBrochures([h(issue+"50"),h(issue+"50&utm_source=x"),h(issue+"51"),h(issue+"52","30.10 - 05.11.2026"),
      h(issue+"53",""),h(STORES.cba.directory),h(STORES.metro.directory)], "cba","2026-11-13");
    expect(rows.map(r=>r.url)).toEqual([issue+"50",issue+"51"]);
    expect(rows[0]?.title).toBe("Брошура CBA: 13.11 – 19.11");
  });
});

describe("retailer page evidence", () => {
  const issue="https://www.cba.bg/brochures_view.php?id=51", key=issueLink(issue)!.key;
  it("does not follow a redirect from the edition to a homepage",async()=>{
    let calls=0;
    const fake=async()=>{ calls++; return new Response(null,{status:302,headers:{location:"https://www.cba.bg/"}}); };
    await expect(readRetailHtml(issue,key,fake)).rejects.toThrow("another page");
    expect(calls).toBe(1);
  });
  it("accepts bounded same-edition HTML",async()=>{
    expect(await readRetailHtml(issue,key,async()=>new Response("issue",{headers:{"content-type":"text/html"}}))).toBe("issue");
    await expect(readRetailHtml(issue,key,async()=>new Response("x",{headers:{"content-type":"text/html","content-length":"3000000"}}))).rejects.toThrow();
  });
});

describe("link-local issue evidence",()=>{
  const link="https://leaflets.kaufland.com/bg-BG/BG_bg_KDZ_1000_BG49-LFT/ar/1000";
  const bg="03.12.2026 - 09.12.2026";
  const window={validFrom:"2026-12-03", validTo:"2026-12-09"};
  it("uses only the actual Kaufland issue anchor, independent of other offers on the directory",()=>{
    const entries=directoryIssues('<p>30.10 - 05.11.2026</p><a href="'+link+'"><p class="m-flyer-tile__validity-date">'+bg+'</p></a>',STORES.kaufland.directory,"kaufland");
    expect(entries[0]?.window).toEqual(window);
    expect(pickBrochures([{url:link,pageText:"JavaScript viewer",directoryWindow:entries[0]?.window}], "kaufland","2026-12-03")[0]).toMatchObject(window);
    expect(pickBrochures([{url:link,pageText:"04.12.2026 – 10.12.2026",directoryWindow:window}], "kaufland","2026-12-03")).toEqual([]);
  });
  it("matches the period to the specific Fantastico card and ignores malformed or commented entries",()=>{
    const a="/special-offers/fantastiko-broshura03.12.2026?id=10", b="/special-offers/koleden-katalog03.12.2026?id=20";
    const card=(url:string,period:string)=>'<div class="brochure-switch hold-options" data-href="'+url+'"><div class="brochure-description">'+period+'</div><a href="'+url+'">Виж</a></div>';
    const entries=directoryIssues(card(a,bg)+card(b,"03.12.2026 - 01.01.2026")+"<!--"+card(b,bg)+"-->", STORES.fantastico.directory,"fantastico");
    expect(entries.map(x=>x.window)).toEqual([window,undefined]);
  });
});
