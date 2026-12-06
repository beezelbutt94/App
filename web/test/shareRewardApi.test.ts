import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ getUser: vi.fn(), getSession: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/config", () => ({ get API_BASE_URL() { return process.env.API_BASE_URL ?? "https://api.koshiyam.app"; } }));
vi.mock("@/lib/supabase", () => ({ sessionClient: async () => ({ auth: { getUser: m.getUser, getSession: m.getSession } }) }));
import { POST } from "../app/(bg)/app/api/share-reward/route";
const request = (origin = "https://koshiyam.app") => new Request("https://koshiyam.app/app/api/share-reward", { method: "POST", headers: { origin } });
beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("API_BASE_URL", "https://preview-api.example.test");
  m.getUser.mockReset().mockResolvedValue({ data: { user: { id: "own" } } });
  m.getSession.mockReset().mockResolvedValue({ data: { session: { access_token: "session-proof" } } });
  m.fetch.mockReset().mockResolvedValue(Response.json({ available: true }));
  vi.stubGlobal("fetch", m.fetch);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("web share reward boundary", () => {
  it("forwards the verified session to the configured preview without redirects", async () => {
    expect(await (await POST(request())).json()).toEqual({ available: true });
    expect(m.fetch).toHaveBeenCalledExactlyOnceWith("https://preview-api.example.test/api/plan/share-reward", expect.objectContaining({ headers: { Authorization: "Bearer session-proof" }, redirect: "error", cache: "no-store" }));
  });
  it.each(["", "https://api.koshiyam.app", "https://api.koshiyam.app.", "http://preview-api.example.test"])("fails closed for an unsafe preview target %s", async target => {
    vi.stubEnv("API_BASE_URL", target);
    expect((await POST(request())).status).toBe(503);
    expect(m.fetch).not.toHaveBeenCalled();
  });
  it("rejects foreign origins and unauthenticated sessions", async () => {
    expect((await POST(request("https://evil.example"))).status).toBe(403);
    m.getUser.mockResolvedValue({ data: { user: null } });
    expect((await POST(request())).status).toBe(401);
    expect(m.fetch).not.toHaveBeenCalled();
  });
  it("keeps failures retryable without inventing success", async () => {
    m.fetch.mockRejectedValue(new Error("redirect blocked"));
    const result = await POST(request());
    expect(result.status).toBe(503);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.json()).not.toHaveProperty("available");
  });
});
