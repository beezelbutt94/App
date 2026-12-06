import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/config", () => ({ WEB_MODE: "qa", SUPABASE_URL: "https://bzetosmkckoqnbcrgmwd.supabase.co" }));
vi.mock("@/lib/supabase", () => ({ sessionClient: async () => ({ auth: { getUser: m.getUser }, rpc: m.rpc }) }));
import { POST } from "../app/(bg)/app/api/browser-link/route";

const host = "https://qa.example.test";
const qr = "af".repeat(16);
const ticket = "11111111-1111-4111-8111-111111111111";
const pending = { phase: "pending", side: "issuer", expires: "2026-12-06T11:00:00.000Z", ticket, code: qr };
function post(body: unknown, origin = host) {
  return POST(new Request(host + "/app/api/browser-link", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("KOSHIYAM_BROWSER_LINK", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  m.getUser.mockResolvedValue({ data: { user: { email_confirmed_at: "2026-11-01" } } });
});
afterEach(() => vi.unstubAllEnvs());
describe("opt-in signed-in QA browser links", () => {
  it("never enables the route in production or without the trial flag", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await post({ op: "status" })).status).toBe(404);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("KOSHIYAM_BROWSER_LINK", "0");
    expect((await post({ op: "create" })).status).toBe(404);
    expect(m.getUser).not.toHaveBeenCalled();
  });
  it("rejects cross-site, malformed and account override requests before authentication", async () => {
    expect((await post({ op: "claim", code: qr }, "https://elsewhere.example")).status).toBe(403);
    for (const req of [null, { op: "create", user_id: "other" }, { op: "confirm", code: "123456" },
      { op: "claim", code: "a".repeat(8192) }, { op: "claim", code: "https://example.test" }]) {
      expect((await post(req)).status).toBe(400);
    }
    expect(m.getUser).not.toHaveBeenCalled();
  });
  it("requires a confirmed account", async () => {
    m.getUser.mockResolvedValue({ data: { user: { id: "a" } } });
    expect((await post({ op: "create" })).status).toBe(401);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("returns only challenge fields and never sends a code on status", async () => {
    m.rpc.mockResolvedValue({ data: { ...pending, session_id: "secret" } });
    const created = await post({ op: "create" });
    expect(created.headers.get("cache-control")).toBe("no-store");
    expect(await created.json()).toEqual(pending);
    expect(await (await post({ op: "status" })).json()).not.toHaveProperty("code");
  });
  it("returns the comparison code only for the claiming session", async () => {
    m.rpc.mockResolvedValue({ data: { ...pending, phase: "claimed", code: "012345", side: "receiver" } });
    expect(await (await post({ op: "claim", code: qr })).json()).toMatchObject({ code: "012345" });
    expect(m.rpc).toHaveBeenCalledWith("qa_browser_link", { op: "claim", ticket: null, value_in: qr });
    m.rpc.mockResolvedValue({ data: { ...pending, phase: "claimed", code: "012345" } });
    expect((await post({ op: "claim", code: qr })).status).toBe(503);
  });
  it("rejects a replay and never exposes SQL errors", async () => {
    m.rpc.mockResolvedValue({ data: { phase: "denied" } });
    expect((await post({ op: "cancel", ticket })).status).toBe(409);
    m.rpc.mockResolvedValue({ error: { message: "private" } });
    const failed = await post({ op: "status" });
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain("private");
  });
});
