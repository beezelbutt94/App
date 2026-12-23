import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {createElement} from "react";
import {KoIcon} from "../components/KoIcon";
import {SiteShell} from "../components/SiteShell";
import {Landing} from "../components/Landing";
import {GettingStarted} from "../components/GettingStarted";
import {GuideExplorer} from "../components/GuideExplorer";
import {BlogArticle} from "../components/BlogArticle";
import {seedPosts} from "../lib/blog";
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
 it("labels the sample menu as an illustration, not a generated menu",()=>{
   const html=renderToStaticMarkup(createElement(Landing,{lang:"bg"}));
   expect(html).toContain("Илюстративен преглед");
   expect(html).toContain("Проверка на профила"); // auth controls resolve on the client
   expect(html).toContain('id="features"');
   expect(html).toContain('id="how"');
   expect(html).toContain('id="pricing"'); // the footer's "Планове" link lands here
   expect(html).toContain("Безплатно за всички");
 });
 it("links only to pages that exist: no brochure pages in the header, footer or landing page",()=>{
   for(const lang of ["bg","en"] as const){
     const html=renderToStaticMarkup(createElement(SiteShell,{lang,children:createElement(Landing,{lang})}));
     const links=[...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
     expect(links.length).toBeGreaterThan(20);
     for(const link of links) expect(link).not.toMatch(/broshuri|brochures|\/app\/cards|#pantry|#budget/);
     expect(html).toContain(lang==="bg"?'href="/media">Видеа<':'href="/media">Videos<');
   }
 });
 it("promises menus and recipes only: no prices, budget, offers, brochures, loyalty cards or pantry on the public pages",()=>{
   const removed=/(?<!\p{L})цен(?:а|и|ата|ите)(?!\p{L})|бюджет|промоци|брошур|спест|лоялност|килер|price|budget|promo|discount|brochure|saving|loyalty|pantry|cheap|Lidl|Kaufland|BILLA/iu;
   const text=(el:Parameters<typeof renderToStaticMarkup>[0])=>renderToStaticMarkup(el).replace(/<[^>]+>/g," ");
   const Guides=GuideExplorer as (props:{lang:"bg"|"en"})=>ReturnType<typeof GuideExplorer>; // its props argument is optional
   for(const lang of ["bg","en"] as const){
     const post=seedPosts(lang).find(p=>p.translationKey==="fresh-eggs")!;
     const pages={
       landing:text(createElement(SiteShell,{lang,children:createElement(Landing,{lang})})),
       start:text(createElement(GettingStarted,{lang})),
       guides:text(createElement(Guides,{lang})),
       article:text(createElement(BlogArticle,{post,related:[],translation:null})),
     };
     for(const [name,body] of Object.entries(pages)){
       expect(body.replace(/\s+/g," ").length,`${lang}/${name} is rendered`).toBeGreaterThan(400);
       expect(body.match(removed),`${lang}/${name}`).toBeNull();
     }
     expect(pages.landing).toContain(lang==="bg"?"МЕНЮ И РЕЦЕПТИ ЗА ТВОЕТО ДОМАКИНСТВО":"MENUS AND RECIPES FOR YOUR HOUSEHOLD");
   }
 });
});
