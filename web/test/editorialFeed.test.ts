import {describe,expect,it} from "vitest";
import type {BlogPost} from "../lib/blog";
import {storyline,tipPosts,tipTags} from "../lib/editorialFeed";

const post=(over:Partial<BlogPost>):BlogPost=>({section:"tricks",locale:"bg",slug:"s",translationKey:"k",title:"Заглавие",summary:"Кратко описание",
 body:{key_points:[],sections:[],quick_tips:[],fun_fact:null},foodCategory:null,tags:[],sources:[],readingMinutes:1,publishedAt:"2026-12-01T08:00:00Z",origin:"agent",...over});

const herbs=post({slug:"bilki",title:"Билките като букет",tags:["билки","herbs","съхранение"],publishedAt:"2026-11-13T05:00:00Z"});
const fridge=post({slug:"hladilnik",title:"Подреден хладилник",tags:["хладилник","Съхранение"],publishedAt:"2026-12-20T05:00:00Z"});
const eggs=post({slug:"yaitsa",section:"food",title:"Пресни яйца",tags:["яйца","съхранение"]});
const all=[herbs,eggs,fridge];

describe("tips come from published kitchen-tricks articles",()=>{
 it("shows only the tricks section, newest first",()=>{
  expect(tipPosts(all).map(p=>p.slug)).toEqual(["hladilnik","bilki"]);
 });
 it("narrows by a search phrase and by a tag, whatever the letter case",()=>{
  expect(tipPosts(all,{query:"букет"}).map(p=>p.slug)).toEqual(["bilki"]);
  expect(tipPosts(all,{tag:"СЪХРАНЕНИЕ"}).map(p=>p.slug)).toEqual(["hladilnik","bilki"]);
  expect(tipPosts(all,{tag:"билки",query:"хладилник"})).toEqual([]);
  expect(tipPosts(all,{tag:"  ",query:"  "})).toHaveLength(2);
 });
 it("offers Bulgarian tags only, most used first, and ignores other sections",()=>{
  expect(tipTags(all)).toEqual(["съхранение","билки","хладилник"]);
  expect(tipTags(all,1)).toEqual(["съхранение"]);
  expect(tipTags([eggs])).toEqual([]);
 });
});

describe("the changelog storyline",()=>{
 const note=(slug:string,publishedAt:string)=>post({section:"maintenance",slug,publishedAt});
 it("groups maintenance notes by Sofia month, newest month and note first",()=>{
  const chapters=storyline([note("a","2026-11-13T05:00:00Z"),herbs,note("c","2026-12-22T00:07:00Z"),note("b","2026-12-02T10:00:00Z")]);
  expect(chapters.map(c=>[c.key,c.posts.map(p=>p.slug)])).toEqual([["2026-12",["c","b"]],["2026-11",["a"]]]);
  expect(chapters[0].label).toMatch(/декември 2026/);
 });
 it("puts a note published late on the last UTC day of a month into the next Sofia month",()=>{
  expect(storyline([note("x","2026-11-30T22:30:00Z")])[0].key).toBe("2026-12");
 });
 it("is empty when nothing is published",()=>{
  expect(storyline([herbs,eggs])).toEqual([]);
 });
});
