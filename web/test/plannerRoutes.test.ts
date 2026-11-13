import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("authenticated web planner navigation", () => {
  it("provides a separate menu history route with the signed-in RLS client", () => {
    const page = read("app/(bg)/app/menus/page.tsx");
    expect(page).toContain("sessionClient()");
    expect(page).toContain("db.auth.getUser()");
    expect(page).toContain('db.from("menus")');
    expect(page).toContain('redirect("/app/login")');
    expect(page).not.toContain("service_role");
  });

  it("provides a shopping route scoped to the latest visible menu", () => {
    const page = read("app/(bg)/app/shopping/page.tsx");
    expect(page).toContain("sessionClient()");
    expect(page).toContain("db.auth.getUser()");
    expect(page).toContain('db.from("grocery_items")');
    expect(page).toContain('.eq("menu_id", menu.id)');
    expect(page).toContain("GroceryReviewList");
  });

  it("links only to actual route targets and the existing dashboard anchors", () => {
    const navigation = read("components/AppOverviewNav.tsx");
    expect(navigation).toContain('href="/app/menus"');
    expect(navigation).toContain('href="/app/shopping"');
    expect(navigation).toContain('href="/app/recipes"');
    expect(navigation).toContain('href="/app/preferences"');
    expect(navigation).toContain('href="#menu-history"');
  });
});
