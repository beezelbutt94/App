import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("KoShiYam authenticated web experience", () => {
  it("keeps signed-in RLS preferences, validated household mutations and explicit allergen guidance", () => {
    const src = source("app/(bg)/app/preferences/page.tsx");
    expect(src).toContain("db.auth.getUser()");
    expect(src).toContain('.eq("user_id",user.id)');
    expect(src).toContain("changeHouseholdStock");
    expect(src).toContain("ks-app-page");
    expect(src).toContain("ks-guide-grid");
    expect(src).toContain("Алергени");
    expect(src).toContain("провер");
  });
  it("keeps user-owned recipe drafts and unverified source notices in the shared visual system", () => {
    const src = source("app/(bg)/app/recipes/page.tsx");
    expect(src).toContain('.eq("owner_id",user.id)');
    expect(src).toContain("savePersonalRecipeDraft");
    expect(src).toContain("ks-guide-grid");
    expect(src).toContain("ks-guide-card");
    expect(src).toContain("алерген");
  });
});
