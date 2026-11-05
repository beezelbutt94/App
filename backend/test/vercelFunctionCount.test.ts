import { readdirSync, readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function apiRoutes(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(path, entry.name);
    if (entry.isDirectory()) return apiRoutes(fullPath);
    return entry.isFile() && extname(entry.name) === ".ts" ? [fullPath] : [];
  });
}

describe("Vercel Hobby deployment limits", () => {
  it("keeps backend serverless function entrypoints at or below 12", () => {
    // Prevents deploying a seemingly green build that Vercel then rejects.
    const root = fileURLToPath(new URL("../api/", import.meta.url));
    const routes = apiRoutes(root);
    expect(routes.length, routes.join("\n")).toBeLessThanOrEqual(12);
    expect(routes.some((r) => r.endsWith("/plan/generate.ts"))).toBe(true);
    expect(routes.some((r) => r.endsWith("/health.ts"))).toBe(true);
    expect(routes.some((r) => r.endsWith("/stores/match.ts"))).toBe(false);
    const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
    expect(config.rewrites).toContainEqual({
      source: "/api/stores/match", destination: "/api/health?operation=store_match",
    });
    for (const [route, operation] of [
      ["manifest", "catalog_manifest"],
      ["changes", "catalog_changes"],
      ["version", "catalog_version"],
    ]) {
      expect(config.rewrites).toContainEqual({
        source: `/api/catalog/${route}`,
        destination: `/api/health?operation=${operation}`,
      });
    }
  });
});
