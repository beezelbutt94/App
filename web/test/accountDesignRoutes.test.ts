import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("KoShiYam authenticated web experience", () => {
  it("keeps signed-in RLS preferences, changes through the validated setup form and explicit allergen guidance", () => {
    const src = source("app/(bg)/app/preferences/page.tsx");
    expect(src).toContain("db.auth.getUser()");
    expect(src).toContain('.eq("user_id",user.id)');
    expect(src).toContain('href="/app/onboarding"');
    // No budget, pantry, shop or loyalty-card settings: the site only makes recipes.
    for (const gone of ["budget_eur", "pantry", "preferred_store_ids", "/app/cards", "changeHouseholdStock"]) expect(src).not.toContain(gone);
    expect(src).toContain("ks-app-page");
    expect(src).toContain("ks-guide-grid");
    expect(src).toContain("Алергени");
    expect(src).toContain("провер");
  });
  it("keeps user-owned recipe drafts and unverified source notices in the shared visual system", () => {
    const src = source("app/(bg)/app/recipes/page.tsx");
    expect(src).toMatch(/\.eq\("owner_id",\s*user\.id\)/);
    expect(src).toContain("RecipeBookForm");
    expect(src).toContain("ks-app-page");
    expect(src).toContain("Алергените");
  });
});
