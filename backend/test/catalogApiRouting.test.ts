import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../api/health.js";

afterEach(() => vi.unstubAllEnvs());

describe("Catalog routes share a single authenticated Hobby serverless function", () => {
  const routes = [
    ["/api/catalog/manifest", "/api/health?operation=catalog_manifest"],
    ["/api/catalog/changes?limit=5", "/api/health?operation=catalog_changes&limit=5"],
    ["/api/catalog/version?version_id=11111111-1111-4111-8111-111111111111",
      "/api/health?operation=catalog_version&version_id=11111111-1111-4111-8111-111111111111"],
  ];
  it("fails closed with 503 when the catalog read feature is disabled", async () => {
    vi.stubEnv("RECIPE_CATALOG_READ_API", "disabled");
    for (const pair of routes) for (const path of pair) {
      const response = await GET(new Request("https://api.test" + path));
      expect(response.status, path).toBe(503);
      const body = await response.json() as { error?: { code?: string } };
      expect(body.error?.code).toBe("catalog_unavailable");
    }
  });
  it("requires a bearer-authenticated non-revoked session when enabled", async () => {
    vi.stubEnv("RECIPE_CATALOG_READ_API", "enabled");
    for (const pair of routes) for (const path of pair) {
      const response = await GET(new Request("https://api.test" + path));
      expect(response.status, path).toBe(401);
      const body = await response.json() as { error?: { code?: string } };
      expect(body.error?.code).toBe("unauthenticated");
    }
  });
});
