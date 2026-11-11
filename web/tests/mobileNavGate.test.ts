import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";

const shell=readFileSync(new URL("../components/AppShell.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../app/globals.css",import.meta.url),"utf8");

describe("mobile navigation release guard",()=>{
 it("has an explicit five-control bottom navigation and accessible More summary",()=>{
  expect(shell).toContain('className="app-bottom-nav"');
  expect(shell).toContain('className="app-mobile-more"');
  expect(shell).toContain('aria-label="Още раздели"');
  for(const label of ["Днес","Меню","Покупки","Рецепти"])expect(shell).toContain('"'+label+'"');
 });
 it("keeps all supporting pages reachable with mobile navigation links",()=>{
  for(const route of ["/app/cards","/app/preferences","/tips","/changelog"])
   expect(shell).toContain('href="'+route+'"');
 });
 it("switches from desktop nav to fixed mobile nav under 760px",()=>{
  expect(css).toContain("@media(max-width:760px)");
  expect(css).toMatch(/\.app-header \.app-nav\s*\{display:none\}/);
  expect(css).toMatch(/\.app-bottom-nav\s*\{position:fixed/);
  expect(css).toContain(".app-mobile-more-links");
 });
});
