import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../app/(bg)/app/api/family-pack-interest/route";

const { insert, identity, rpc } = vi.hoisted(() => ({
  insert: vi.fn(),
  identity: vi.fn(), rpc: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  sessionClient: async () => ({ auth: { getUser: identity }, from: () => ({ insert }), rpc }),
}));

import { qaApis, qaDb } from "@/lib/deployment";
vi.mock("@/lib/config", async () => {
  const { qaApis, qaDb } = await import("@/lib/deployment");
  return { WEB_MODE: "qa", API_BASE_URL: qaApis[0], SUPABASE_URL: qaDb };
});
const origin = "https://preview.example.test";
function request(body = '{"consent":true}', source = origin) {
  return new Request(origin + "/app/api/family-pack-interest", {
    method: "POST", headers: { Origin: source, "Content-Type": "application/json" }, body,
  });
}

beforeEach(() => {
  vi.stubEnv("FAMILY_PACK_PILOT", "enabled");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("API_BASE_URL", qaApis[0]!);
  vi.stubEnv("ADMIN_API_BASE_URL", qaApis[0]!);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", qaDb);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_exampletestfixture");
  rpc.mockReset();
  insert.mockReset().mockResolvedValue({ error: null });
  identity.mockReset().mockResolvedValue({
    data: { user: { id: "verified-user", email: "test@example.invalid", email_confirmed_at: "2026-11-16" } },
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("family pack interest", () => {
  it("rejects production and mixed preview origins even with the flag set", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await POST(request())).status).toBe(404);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("ADMIN_API_BASE_URL", "https://api.koshiyam.app");
    expect((await POST(request())).status).toBe(404);
    expect(identity).not.toHaveBeenCalled();
  });
  it("uses the current session and never caches a positive role result", async () => {
    rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: false });
    const allowed = await GET();
    expect(allowed.headers.get("cache-control")).toBe("no-store");
    expect(await allowed.json()).toEqual({ operator: true });
    expect(await (await GET()).json()).toEqual({ operator: false });
    expect(rpc).toHaveBeenCalledTimes(2);
  });
  it("stores only the verified account identifier and explicit intent", async () => {
    const res = await POST(request('{"consent":true,"user_id":"supplied-by-client","email":"other@example.invalid"}'));
    expect(await res.json()).toEqual({ saved: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(insert).toHaveBeenCalledExactlyOnceWith({ user_id: "verified-user", contact_requested: true });
  });

  it("does not say a duplicate or withdrawn request was reactivated", async () => {
    insert.mockResolvedValue({ error: { code: "23505" } });
    expect(await (await POST(request())).json()).toEqual({ unchanged: true });
  });

  it("fails closed for a disabled pilot, foreign origin, or invalid body", async () => {
    expect((await POST(request("{}", "https://example.invalid"))).status).toBe(403);
    expect((await POST(request('{"consent":false}'))).status).toBe(400);
    expect((await POST(request("{" + " ".repeat(9000)))).status).toBe(400);
    vi.stubEnv("FAMILY_PACK_PILOT", "");
    expect((await POST(request())).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
  });

  it("requires a verified email and reports a temporary storage error", async () => {
    identity.mockResolvedValueOnce({ data: { user: { id: "pending", email: "test@example.invalid" } } });
    expect((await POST(request())).status).toBe(401);
    expect(insert).not.toHaveBeenCalled();
    insert.mockResolvedValue({ error: { code: "42P01" } });
    expect((await POST(request())).status).toBe(503);
  });
});
