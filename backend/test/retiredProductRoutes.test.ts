/**
 * КоШиЯм plans recipes only. The two product routes stay for one reason: the published Android app (1.4.0) still
 * calls them. It must get an answer it already understands, from code that touches no price data at all.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ user: vi.fn(), db: vi.fn() }));
vi.mock("../src/supabase.js", () => ({ requireUser: m.user, db: m.db, must: <T>(r: { data: T }) => r.data }));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn(async () => undefined) }));

import { POST as promotions } from "../api/products/promotions.js";
import { POST as searchOnline } from "../api/products/search-online.js";
import { HttpError } from "../src/http.js";

const post = (path: string, body: unknown) => new Request(`https://api.example.test${path}`, {
  method: "POST", headers: { "content-type": "application/json", authorization: "Bearer app-jwt" }, body: JSON.stringify(body),
});
const sofiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());

beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue({ id: "00000000-0000-4000-8000-000000000001" });
});

describe("POST /api/products/promotions", () => {
  it("answers the app's daily request with an empty list, which also clears the offers it stored earlier", async () => {
    const response = await promotions(post("/api/products/promotions", { store_ids: ["11111111-1111-4111-8111-111111111111"] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [], as_of: sofiaToday() });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(m.db).not.toHaveBeenCalled();
  });

  it("gives the same answer whatever is sent, without reading the body", async () => {
    const response = await promotions(new Request("https://api.example.test/api/products/promotions", { method: "POST", body: "not json" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [], as_of: sofiaToday() });
  });

  it("still asks for a signed-in user", async () => {
    m.user.mockRejectedValue(new HttpError(401, "unauthenticated", "Sign in first"));
    const response = await promotions(post("/api/products/promotions", {}));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "unauthenticated" } });
  });
});

describe("POST /api/products/search-online", () => {
  it("tells the app the search is gone, so it shows its own 'not available' text", async () => {
    const response = await searchOnline(post("/api/products/search-online", { query: "ориз", store_ids: [] }));
    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({ error: { code: "search_retired", message: "Product search is no longer available." } });
    expect(m.db).not.toHaveBeenCalled();
  });

  it("still asks for a signed-in user", async () => {
    m.user.mockRejectedValue(new HttpError(401, "unauthenticated", "Sign in first"));
    expect((await searchOnline(post("/api/products/search-online", { query: "ориз" }))).status).toBe(401);
  });
});

describe("the two routes carry no price code", () => {
  it.each(["api/products/promotions.ts", "api/products/search-online.ts"])("%s imports only the HTTP and sign-in helpers", (file) => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    expect(imports.sort()).toEqual(["../../src/http.js", "../../src/supabase.js"]);
  });
});
