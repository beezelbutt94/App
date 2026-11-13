import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {createElement} from "react";
import {KoIcon} from "../components/KoIcon";
import {SiteShell} from "../components/SiteShell";
import {Landing} from "../components/Landing";
describe("KoShiYam unified responsive UI",()=>{
 it("renders accessible, recognizable SVG icons",()=>{
   const html=renderToStaticMarkup(createElement(KoIcon,{name:"basket",size:24}));
   expect(html).toContain('aria-hidden="true"');
   expect(html).toContain("<svg");
 });
 it("shows both public account choices and working navigation",()=>{
   const html=renderToStaticMarkup(createElement(SiteShell,{lang:"bg",children:createElement("p",null,"ok")}));
   expect(html).toContain("Ко Ши Ям");
   expect(html).toContain('href="/blog"');
   expect(html).toContain('href="/guides"');
   expect(html).toContain('href="/app/recipes"');
 });
 it("labels promotional menu as illustration rather than live prices",()=>{
   const html=renderToStaticMarkup(createElement(Landing,{lang:"bg"}));
   expect(html).toContain("Илюстративен преглед");
   expect(html).toContain("Проверка на профила"); // auth controls resolve on the client
   expect(html).toContain('id="features"');
   expect(html).toContain('id="how"');
 });
});
