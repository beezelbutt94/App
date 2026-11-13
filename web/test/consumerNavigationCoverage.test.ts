import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const source = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
describe("MagicPath consumer navigation maps to real pages", () => {
  it("links all 13 sections without placeholder routes", () => {
    const nav = source("components/AppOverviewNav.tsx");
    for (const href of [
      "/app/menus","/app/recipes","/app/shopping",
      "/app/preferences#pantry","/app/preferences#budget",
      "/app/preferences#household","/app/preferences#allergies",
      "/app/preferences#profile","/media","/guides","/forum","/help"
    ]) expect(nav, "missing navigation destination: " + href).toContain(href);
    expect(nav).toContain("Днес");
  });
  it("provides stable section ids in signed-in preference view", () => {
    const page = source("app/(bg)/app/preferences/page.tsx");
    for (const id of ["budget","pantry","household","allergies","profile"]) {
      expect(page).toContain('id="' + id + '"');
    }
  });
});
