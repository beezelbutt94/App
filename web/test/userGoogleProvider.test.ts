import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/(bg)/app/auth/provider/route";

vi.mock("@/lib/config", () => ({
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "public-test-key",
}));
afterEach(() => vi.unstubAllGlobals());

describe("public web Google provider preflight", () => {
  it("returns enabled when Supabase enables Google", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ external: { google: true } }) });
    vi.stubGlobal("fetch", fetchMock);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).toHaveBeenCalledWith("https://example.supabase.co/auth/v1/settings", expect.objectContaining({ cache: "no-store" }));
  });
  it("does not redirect to a disabled provider", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ external: { google: false } }) }));
    const res = await GET();
    expect(await res.json()).toEqual({ enabled: false });
  });
  it("fails closed on provider status outage", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ enabled: false });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
