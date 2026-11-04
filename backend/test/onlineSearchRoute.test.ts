import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), preferences: vi.fn(), stores: vi.fn(), search: vi.fn() }));
vi.mock("../src/supabase.js", () => ({
  requireUser: mocks.requireUser,
  db: () => ({ from: (table: string) => table === "preferences"
    ? { select: (columns: string) => ({ eq: (_column: string, user: string) => ({ maybeSingle: () => mocks.preferences(columns, user) }) }) }
    : { select: () => ({ in: (column: string, ids: string[]) => mocks.stores(column, ids) }) } }),
  must: (result: { data: unknown; error: { message: string } | null }, context: string) => {
    if (result.error) throw new Error(`${context}: ${result.error.message}`);
    return result.data;
  },
}));
vi.mock("../src/onlineSearch.js", () => ({
  CHAIN_HOSTS: { lidl: "lidl.bg", kaufland: "kaufland.bg" }, searchOnline: mocks.search,
}));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));
import { POST } from "../api/products/search-online.js";
import { HttpError } from "../src/http.js";
const request = () => new Request("https://api.example/api/products/search-online", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "rice" }),
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "controlled-user" });
  mocks.preferences.mockImplementation(async (columns: string) => columns === "preferred_store_ids"
    ? { data: { preferred_store_ids: ["chosen-store"] }, error: null }
    : { data: null, error: { message: `column preferences.${columns} does not exist` } });
  mocks.stores.mockResolvedValue({ data: [{ chain_code: "lidl" }], error: null });
  mocks.search.mockResolvedValue([]);
});
describe("authenticated online-search route", () => {
  it("reads the actual preferences column and searches only the selected retailer", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.preferences).toHaveBeenCalledWith("preferred_store_ids", "controlled-user");
    expect(mocks.stores).toHaveBeenCalledWith("id", ["chosen-store"]);
    expect(mocks.search).toHaveBeenCalledWith("rice", ["lidl"]);
  });
  it("retains supported retailers for a shopper without selected stores", async () => {
    mocks.preferences.mockResolvedValue({ data: null, error: null });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.stores).not.toHaveBeenCalled();
    expect(mocks.search).toHaveBeenCalledWith("rice", ["lidl", "kaufland"]);
  });
  it("rejects a revoked session before database or provider work", async () => {
    mocks.requireUser.mockRejectedValue(new HttpError(401, "unauthenticated", "Session ended"));
    expect((await POST(request())).status).toBe(401);
    expect(mocks.preferences).not.toHaveBeenCalled();
    expect(mocks.search).not.toHaveBeenCalled();
  });
});
