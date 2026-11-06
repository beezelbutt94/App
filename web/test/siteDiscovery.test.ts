import {describe,it,expect} from "vitest";
import robots from "../app/robots";
import sitemap from "../app/sitemap";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
describe("public site discovery and brand",()=>{
  it("has public bilingual and editorial sitemap routes without private pages",()=>{
    const urls=sitemap().map(x=>x.url);
    expect(urls).toContain("https://koshiyam.app/");
    for(const route of ["/en","/blog","/guides","/forum","/media"]) expect(urls).toContain("https://koshiyam.app"+route);
    expect(urls.some(x=>x.includes("/app")||x.includes("/admin")||x.includes("/api"))).toBe(false);
  });
  it("does not invite crawlers into authenticated or admin routes",()=>{
    const rule=robots().rules;
    expect(JSON.stringify(rule)).toContain("/admin");
    expect(JSON.stringify(rule)).toContain("/app");
    expect(robots().sitemap).toBe("https://koshiyam.app/sitemap.xml");
  });
  it("serves a real, branded SVG favicon",()=>{
    const svg=readFileSync(resolve(process.cwd(),"app/icon.svg"),"utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain("Ко Ши Ям?");
  });
});
