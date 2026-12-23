import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireAdmin, getSession } = vi.hoisted(() => ({requireAdmin: vi.fn(), getSession: vi.fn()}));
vi.mock("../lib/admin", () => ({requireAdmin}));
vi.mock("../lib/supabase", () => ({sessionClient: async () => ({auth: {getSession}})}));
import { boardRequest } from "../lib/board";

const key = "test-server-bridge-key-".repeat(3);
const snapshot = {audience: "admin", queue: [], ceo: {metrics: {}, usage: []}};
const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BOARD_BRIDGE_SECRET", key);
  vi.stubEnv("ADMIN_API_BASE_URL", "https://api.koshiyam.app");
  vi.stubGlobal("fetch", fetcher);
  requireAdmin.mockResolvedValue({email: "admin@example.invalid"});
  getSession.mockResolvedValue({data: {session: {access_token: "test-jwt"}}, error: null});
  fetcher.mockResolvedValue(new Response(JSON.stringify(snapshot)));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("web administrator board transport", () => {
  it("rejects a non-administrator before acquiring or forwarding its session", async () => {
    requireAdmin.mockRejectedValue(new Error("administrator required"));
    await expect(boardRequest()).rejects.toThrow("administrator required");
    expect(getSession).not.toHaveBeenCalled(); expect(fetcher).not.toHaveBeenCalled();
  });
  it("fails closed without the separate bridge key or a verified session", async () => {
    vi.stubEnv("BOARD_BRIDGE_SECRET", "");
    await expect(boardRequest()).rejects.toThrow("not configured");
    vi.stubEnv("BOARD_BRIDGE_SECRET", key);
    getSession.mockResolvedValue({data: {session: null}, error: null});
    await expect(boardRequest()).rejects.toThrow("session expired");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("never sends administrator credentials to an arbitrary configured API origin", async () => {
    vi.stubEnv("ADMIN_API_BASE_URL", "https://attacker.example");
    await expect(boardRequest()).rejects.toThrow("Unexpected administrator API origin");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("signs method, path, JWT and body without disclosing the bridge secret or following redirects", async () => {
    await boardRequest({action: "draft_trend"});
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://api.koshiyam.app/api/health?admin=board");
    expect(init?.redirect).toBe("error"); expect(init?.cache).toBe("no-store");
    const h = new Headers(init?.headers);
    const hash = (s: string) => createHash("sha256").update(s).digest("hex");
    const canonical = ["POST", "/api/health?admin=board", h.get("x-board-time"), h.get("x-board-nonce"),
      hash("Bearer test-jwt"), hash(String(init?.body))].join("\n");
    expect(h.get("x-board-signature")).toBe(createHmac("sha256", key).update(canonical).digest("hex"));
    expect(JSON.stringify(init)).not.toContain(key);
  });
  it("rejects the old public health shape during an independent deployment cutover", async () => {
    fetcher.mockResolvedValue(new Response(JSON.stringify({ok: true, ai: {providers: []}})));
    await expect(boardRequest()).rejects.toThrow("response contract is unavailable");
  });
  it("accepts a snapshot with or without the retired price-collection lists", async () => {
    // The API released before the recipe-only change still sends them; the one after it sends them empty.
    await expect(boardRequest()).resolves.toEqual(snapshot);
    const older = {...snapshot, ceo: {...snapshot.ceo, scrapers: [{source: "kzp", chain_code: "lidl", runs: 7, success_rate: 100}],
      quarantined: [{id: 1, quarantine_reason: "glitch", observed_at: "2026-12-01T00:00:00Z"}]}};
    fetcher.mockResolvedValue(new Response(JSON.stringify(older)));
    await expect(boardRequest()).resolves.toEqual(older);
  });
});
