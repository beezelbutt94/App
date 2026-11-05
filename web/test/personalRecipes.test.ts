import { describe, expect, it } from "vitest";
import { cleanRecipeLink, parseRecipeDraft } from "../lib/personalRecipes";

describe("private recipe book input safety", () => {
  it("accepts only a bounded public HTTPS recipe link", () => {
    expect(cleanRecipeLink("https://example.org/recipe?x=1")).toBe("https://example.org/recipe?x=1");
    expect(cleanRecipeLink("http://example.org/recipe")).toBeNull();
    expect(cleanRecipeLink("https://127.0.0.1/private")).toBeNull();
    expect(cleanRecipeLink("https://localhost/recipe")).toBeNull();
    expect(cleanRecipeLink("https://[::1]/")).toBeNull();
    expect(cleanRecipeLink("https://user:pass@example.com/recipe")).toBeNull();
    expect(cleanRecipeLink("file:///etc/passwd")).toBeNull();
  });
  it("rejects drafts without useful input, and bounds user-controlled text", () => {
    const form = new FormData();
    form.set("title", "Боб чорба");
    expect(parseRecipeDraft(form)).toBeNull();
    form.set("source_url", "https://recipes.example.org/bean-soup");
    expect(parseRecipeDraft(form)).toEqual({title:"Боб чорба",source_url:"https://recipes.example.org/bean-soup",ingredients_text:"",instructions_text:""});
    form.set("title", "x".repeat(241));
    expect(parseRecipeDraft(form)).toBeNull();
  });
});
