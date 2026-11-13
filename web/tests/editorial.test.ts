import { describe, expect, it } from "vitest";
import { filterPublishedArticles, verifiedReleaseNotes, type Article, type ReleaseNote } from "../lib/editorial";

const articles: Article[] = [
  {slug:"draft",title:"Скрита статия",category:"Планиране",summary:"",body:"",publishedAt:"",status:"draft",sources:[]},
  {slug:"approved",title:"Планиране на менюто",category:"Планиране",summary:"",body:"",publishedAt:"2026-11-01",status:"published",sources:["https://example.org/source"]},
];
describe("editorial publication gates",()=>{
 it("never exposes draft content as published",()=>{
   expect(filterPublishedArticles(articles).map(a=>a.slug)).toEqual(["approved"]);
 });
 it("filters by category and search without exposing drafts",()=>{
   expect(filterPublishedArticles(articles,{category:"Планиране",query:"менюто"}).map(a=>a.slug)).toEqual(["approved"]);
   expect(filterPublishedArticles(articles,{query:"скрита"})).toEqual([]);
 });
 it("never treats planned or unverified notes as deployed",()=>{
   const releases:ReleaseNote[]=[
      {id:"pending",title:"Очаква",date:"2026-11-10",kind:"improvement",status:"planned",deploymentUrl:""},
      {id:"unverified",title:"Непотвърдено",date:"2026-11-10",kind:"fix",status:"deployed",deploymentUrl:""},
      {id:"verified",title:"Потвърдено",date:"2026-11-09",kind:"fix",status:"deployed",deploymentUrl:"https://github.com/example/repo/actions/runs/123"}
   ];
   expect(verifiedReleaseNotes(releases).map(r=>r.id)).toEqual(["verified"]);
 });
});
