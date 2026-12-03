import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vercel rejects the whole deployment when vercel.json breaks its schema, so check the limits it enforces.
describe("vercel.json build-skip rule", () => {
  for (const app of ["backend", "web"]) {
    it(`${app}: ignoreCommand is set and within Vercel's 256-character limit`, () => {
      const config = JSON.parse(readFileSync(new URL(`../../${app}/vercel.json`, import.meta.url), "utf8")) as { ignoreCommand?: unknown };
      expect(typeof config.ignoreCommand).toBe("string");
      expect((config.ignoreCommand as string).length).toBeLessThanOrEqual(256);
    });
  }
  it("backend invokes the script covered by build-skip behavior tests", () => {
    const read = (app: string) => (JSON.parse(readFileSync(new URL(`../../${app}/vercel.json`, import.meta.url), "utf8")) as { ignoreCommand: string }).ignoreCommand;
    expect(read("backend")).toBe("node scripts/ignore-unchanged-build.mjs");
    expect(readFileSync(new URL("../scripts/ignore-unchanged-build.mjs", import.meta.url), "utf8")).toContain("VERCEL_GIT_PREVIOUS_SHA");
  });
  it("web builds when its shell comparison cannot be made", () => {
    const config = JSON.parse(readFileSync(new URL("../../web/vercel.json", import.meta.url), "utf8")) as { ignoreCommand: string };
    expect(config.ignoreCommand).toContain("|| exit 1");
  });
});
