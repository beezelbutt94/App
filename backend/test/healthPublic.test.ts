/** The public health answer: is the service up, can the planner cook (recipes and ingredients), can the AI answer. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  tables: [] as string[],
  count: { count: 251 as number | null, error: null as null | { message: string } },
  reportError: vi.fn(async () => undefined),
}));
vi.mock("../src/supabase.js", () => ({
  db: () => ({ from: (table: string) => { state.tables.push(table); return { select: () => Promise.resolve(state.count) }; } }),
  must: <T>(r: { data: T }) => r.data,
  requireUser: async () => { throw new Error("not used"); },
}));
vi.mock("../src/observability.js", () => ({ reportError: state.reportError }));
vi.mock("../src/ai/client.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/ai/client.js")>()),
  gatewayStatus: async () => ({ configured: true }), providers: () => ["gateway"],
}));

import { GET } from "../api/health.js";
import { LIBRARY } from "../src/library/recipes.js";

beforeEach(() => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
  })) vi.stubEnv(key, value);
  state.tables.length = 0;
  state.count = { count: 251, error: null };
  state.reportError.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/health", () => {
  it("reports the recipe library and the ingredient catalogue, and says nothing about prices", async () => {
    const response = await GET(new Request("https://api.example.test/api/health"));
    expect(response.status).toBe(200);
    const body = await response.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["ai", "ok", "planner", "time"]);
    expect(body).toMatchObject({
      ok: true,
      ai: { providers: ["gateway"], gateway: { configured: true } },
      planner: { mode: "library", library_recipes: LIBRARY.length, ingredients: 251 },
    });
    expect(LIBRARY.length).toBeGreaterThan(100);
    expect(JSON.stringify(body)).not.toMatch(/price|promo|store|offer/i);
    // The ingredient catalogue is the only table read: no price, product or shop table is touched.
    expect(state.tables).toEqual(["ingredients"]);
  });

  it("answers 503 when the catalogue cannot be counted, instead of claiming the planner can cook", async () => {
    state.count = { count: null, error: { message: "statement timeout" } };
    const response = await GET(new Request("https://api.example.test/api/health"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(state.reportError).toHaveBeenCalledWith(expect.any(Error), { route: "/api/health" });
  });
});
