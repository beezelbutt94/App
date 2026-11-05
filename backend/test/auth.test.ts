import { generateKeyPairSync, sign } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "../src/supabase.js";

const session = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: session.rpc }) }));

const URL_ = "https://testproject.supabase.co";
const SESSION_ID = "3f0c2c1e-0000-4000-8000-000000000002";
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "ES256", use: "sig" };

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims: Record<string, unknown>, key = privateKey): string {
  const head = b64({ alg: "ES256", typ: "JWT", kid: "test-key" });
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ sub: "3f0c2c1e-0000-4000-8000-000000000001", email: "ana@example.com", role: "authenticated",
    aud: "authenticated", iss: `${URL_}/auth/v1`, iat: now, exp: now + 3600, session_id: SESSION_ID, ...claims });
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const call = (t?: string) => requireUser(new Request("https://api.example/x", { headers: t ? { authorization: `Bearer ${t}` } : {} }));

const saved = { ...process.env };
beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: URL_, SUPABASE_JWKS: JSON.stringify({ keys: [jwk] }), SUPABASE_SECRET_KEY: "sb_secret_test_key_for_unit_tests",
    ANTHROPIC_API_KEY: "test-anthropic-key", PUBLIC_BASE_URL: "https://api.example", CRON_SECRET: "cron-secret-for-tests",
  });
});
afterAll(() => { process.env = saved; });
beforeEach(() => { session.rpc.mockReset(); session.rpc.mockResolvedValue({ data: true, error: null }); });

describe("requireUser (@supabase/server JWT verification)", () => {
  it("accepts a token signed by the project's key", async () => {
    await expect(call(token({}))).resolves.toEqual({ id: "3f0c2c1e-0000-4000-8000-000000000001", email: "ana@example.com", sessionId: SESSION_ID });
    expect(session.rpc).toHaveBeenCalledWith("board_dashboard_session_live", {
      p_user_id: "3f0c2c1e-0000-4000-8000-000000000001", p_session_id: SESSION_ID,
    });
  });

  it.each([false, null])("rejects a valid JWT whose session is revoked, deleted or not found (%s)", async (data) => {
    session.rpc.mockResolvedValue({ data, error: null });
    await expect(call(token({}))).rejects.toMatchObject({ status: 401, code: "unauthenticated" });
  });

  it.each([undefined, "not-a-uuid"])("rejects missing or malformed session claims before querying (%s)", async (session_id) => {
    await expect(call(token({ session_id }))).rejects.toMatchObject({ status: 401 });
    expect(session.rpc).not.toHaveBeenCalled();
  });

  it("fails closed when session validation is unavailable", async () => {
    session.rpc.mockResolvedValue({ data: null, error: { message: "private database connection details" } });
    await expect(call(token({}))).rejects.toMatchObject({ status: 503, code: "auth_unavailable",
      message: "Session validation is temporarily unavailable" });
    session.rpc.mockRejectedValue(new Error("private database connection details"));
    await expect(call(token({}))).rejects.toMatchObject({ status: 503, code: "auth_unavailable",
      message: "Session validation is temporarily unavailable" });
  });

  it("rejects missing, forged, expired, foreign and anonymous tokens", async () => {
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    const now = Math.floor(Date.now() / 1000);
    await expect(call()).rejects.toMatchObject({ status: 401, message: "Sign in first" });
    await expect(call(token({}, other))).rejects.toMatchObject({ status: 401 });
    await expect(call(token({ exp: now - 60 }))).rejects.toMatchObject({ status: 401 });
    await expect(call(token({ iss: "https://evil.supabase.co/auth/v1" }))).rejects.toMatchObject({ status: 401 });
    await expect(call(token({ aud: "anon" }))).rejects.toMatchObject({ status: 401 });
    expect(session.rpc).not.toHaveBeenCalled();
  });
});
