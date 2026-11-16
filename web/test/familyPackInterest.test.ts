import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/(bg)/app/api/family-pack-interest/route";

const { insert, identity } = vi.hoisted(() => ({
  insert: vi.fn(),
  identity: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  sessionClient: async () => ({ auth: { getUser: identity }, from: () => ({ insert }) }),
}));

const origin = "https://koshiyam.app";
function request(body = '{"consent":true}', source = origin) {
  return new Request(origin + "/app/api/family-pack-interest", {
    method: "POST", headers: { Origin: source, "Content-Type": "application/json" }, body,
  });
}

beforeEach(() => {
  vi.stubEnv("FAMILY_PACK_PILOT", "enabled");
  insert.mockReset().mockResolvedValue({ error: null });
  identity.mockReset().mockResolvedValue({
    data: { user: { id: "verified-user", email: "test@example.invalid", email_confirmed_at: "2026-11-16" } },
  });
});

afterEach(() => vi.unstubAllEnvs());

describe("family pack interest", () => {
  it("stores only the verified account identifier and explicit intent", async () => {
    const res = await POST(request('{"consent":true,"user_id":"supplied-by-client","email":"other@example.invalid"}'));
    expect(await res.json()).toEqual({ saved: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(insert).toHaveBeenCalledExactlyOnceWith({ user_id: "verified-user", contact_requested: true });
  });

  it("returns the same confirmation on a duplicate request", async () => {
    insert.mockResolvedValue({ error: { code: "23505" } });
    expect(await (await POST(request())).json()).toEqual({ saved: true });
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
