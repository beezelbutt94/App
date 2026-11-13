import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vercel rejects the whole deployment when vercel.json breaks its schema, so check the limits it enforces.
describe("vercel.json build-skip rule", () => {
  for (const app of ["backend", "web"]) {
    it(`${app}: ignoreCommand is set and within Vercel's 256-character limit`, () => {
      const config = JSON.parse(readFileSync(new URL(`../../${app}/vercel.json`, import.meta.url), "utf8")) as { ignoreCommand?: unknown };
      expect(typeof config.ignoreCommand).toBe("string");
      expect((config.ignoreCommand as string).length).toBeLessThanOrEqual(256);
      // Builds whenever the comparison cannot be made: never skip on an unknown base.
      expect(config.ignoreCommand).toContain("|| exit 1");
    });
  }
  it("both apps use the same rule", () => {
    const read = (app: string) => (JSON.parse(readFileSync(new URL(`../../${app}/vercel.json`, import.meta.url), "utf8")) as { ignoreCommand: string }).ignoreCommand;
    expect(read("web")).toBe(read("backend"));
  });
});
