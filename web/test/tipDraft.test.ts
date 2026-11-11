import { describe, expect, it } from "vitest";
import { filterPublishedArticles } from "../lib/editorial";
import { longestSharedRun, tipDraftProblems, toReviewArticle, type TipDraft } from "../lib/tipDraft";

const body = Array.from({ length: 14 }, (_, i) => `Нарежи лука на тънки полумесеци и го остави ${i + 1} минути със щипка сол преди пържене.`).join(" ");
const draft = (over: Partial<TipDraft> = {}): TipDraft => ({
  title: "Как да карамелизираш лук без да загори", category: "Техники за готвене",
  summary: "Бавен огън, широк тиган и малко търпение правят лука сладък, без да горчи.",
  body, sources: ["https://example.bg/statia/luk"], ...over,
});

describe("tips agent gate", () => {
  it("lets a sourced draft written in its own words go to review, never straight to the site", () => {
    expect(tipDraftProblems(draft())).toEqual([]);
    const article = toReviewArticle(draft());
    expect(article.status).toBe("review");
    expect(article.publishedAt).toBe("");
    expect(filterPublishedArticles([article])).toEqual([]);
  });
  it.each([
    ["no source", { sources: [] }], ["a non-https source", { sources: ["http://example.bg/a"] }],
    ["an internal address", { sources: ["https://localhost/a"] }], ["an unknown category", { category: "Диети" }],
    ["a one-line body", { body: "Соли накрая." }], ["a missing title", { title: "Лук" }],
    ["a health claim", { body: body + " Този лук лекува настинка." }],
    ["an allergen promise", { summary: "Рецептата е напълно без алергени и подходяща за всички у дома, винаги." }],
  ])("rejects %s", (_name, over) => {
    expect(tipDraftProblems(draft(over)).length).toBeGreaterThan(0);
    expect(() => toReviewArticle(draft(over))).toThrow();
  });
  it("rejects text copied from the source and accepts a retelling", () => {
    const source = { url: "https://example.bg/statia/luk",
      text: "За да карамелизирате лука равномерно, използвайте широк тиган с дебело дъно и го гответе на слаб огън поне двадесет минути, като разбърквате често." };
    const copied = draft({ body: body + " " + source.text });
    expect(tipDraftProblems(copied, [source]).join(" ")).toContain("Преразкажи със свои думи");
    expect(tipDraftProblems(draft(), [source])).toEqual([]);
  });
  it("measures the longest shared run of words regardless of case and punctuation", () => {
    expect(longestSharedRun("Соли лука в началото, не накрая!", "соли лука в началото")).toBe(4);
    expect(longestSharedRun("едно две три", "четири пет")).toBe(0);
  });
});
