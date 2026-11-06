import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const { getUser, exchange, verifyOtp, createClient } = vi.hoisted(() => ({
  getUser: vi.fn(), exchange: vi.fn(), verifyOtp: vi.fn(), createClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: createClient }));
vi.mock("@/lib/config", () => ({
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key",
}));
vi.mock("@/lib/authFeedback", () => ({ classifyAuthFailure: () => "expired_link" }));
import { GET, POST } from "../app/(bg)/app/auth/callback/route";
const origin = "https://koshiyam.app";
const url = origin + "/app/auth/callback";
const token = "b".repeat(64);
beforeEach(() => {
  vi.clearAllMocks();
  verifyOtp.mockResolvedValue({ error: null });
  exchange.mockResolvedValue({ error: null });
  getUser.mockResolvedValue({ data: { user: { id: "test-user" } }, error: null });
  createClient.mockReturnValue({ auth: { getUser, exchangeCodeForSession: exchange, verifyOtp } });
});
async function firstStep(type = "signup") {
  const response = await GET(new NextRequest(url + "?token_hash=" + token + "&type=" + type));
  const html = await response.text();
  return { response, html,
    csrf: html.match(/name="csrf" value="([0-9a-f]{64})"/)?.[1] ?? "",
    cookie: response.cookies.get("kym-email-csrf")?.value ?? "" };
}
function submit(type: string, nonce: string, cookie: string, formOrigin = origin) {
  return POST(new NextRequest(url, {
    method: "POST",
    headers: {
      origin: formOrigin,
      cookie: "kym-email-csrf=" + cookie,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({token_hash: token, type, csrf: nonce}).toString(),
  }));
}
describe("email callback login CSRF", () => {
  it("does not create a session on GET even with a valid attacker-supplied token", async () => {
    const {response, html} = await firstStep();
    expect(response.status).toBe(200);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(html).toContain("Потвърди и продължи");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
  it("rejects direct, forged and cross-site POSTs", async () => {
    const {csrf, cookie} = await firstStep();
    expect((await submit("signup", csrf, "")).status).toBe(303);
    expect((await submit("signup", "a".repeat(64), cookie)).status).toBe(303);
    expect((await submit("signup", csrf, cookie, "https://evil.invalid")).status).toBe(303);
    expect(verifyOtp).not.toHaveBeenCalled();
  });
  it("accepts only explicit same-origin OTP confirmation and clears the nonce", async () => {
    const {csrf, cookie} = await firstStep();
    const result = await submit("signup", csrf, cookie);
    expect(result.headers.get("location")).toBe(origin + "/app");
    expect(result.cookies.get("kym-email-csrf")?.maxAge).toBe(0);
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: token, type: "signup" });
  });
  it("redirects recovery tokens to the password-reset screen", async () => {
    const {csrf, cookie} = await firstStep("recovery");
    expect((await submit("recovery", csrf, cookie)).headers.get("location"))
      .toBe(origin + "/app/password-reset");
  });
  it("does not break OAuth PKCE GET exchange", async () => {
    const response = await GET(new NextRequest(url + "?code=oauth-code"));
    expect(response.status).toBe(303);
    expect(exchange).toHaveBeenCalledWith("oauth-code");
  });
  it("allows Supabase SHA-224 and PKCE-prefixed email token hashes without GET authentication", async () => {
    for (const hash of ["a".repeat(56), "b".repeat(64), "pkce_" + "c".repeat(56), "pkce_" + "d".repeat(64)]) {
      const response = await GET(new NextRequest(url + "?token_hash=" + hash + "&type=email"));
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain('name="token_hash" value="' + hash + '"');
      expect(verifyOtp).not.toHaveBeenCalled();
    }
  });
  it("passes PKCE-prefixed SHA-224 email hashes unchanged through CSRF-protected POST", async () => {
    const hash = "pkce_" + "f".repeat(56);
    const response = await GET(new NextRequest(url + "?token_hash=" + hash + "&type=email"));
    expect(response.status).toBe(200);
    const html = await response.text();
    const csrf = html.match(/name="csrf" value="([0-9a-f]{64})"/)?.[1] ?? "";
    const cookie = response.cookies.get("kym-email-csrf")?.value ?? "";
    const verified = await POST(new NextRequest(url, {
      method: "POST",
      headers: {
        origin,
        cookie: "kym-email-csrf=" + cookie,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ token_hash: hash, type: "email", csrf }).toString(),
    }));
    expect(verified.headers.get("location")).toBe(origin + "/app");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: hash, type: "email" });
  });
  it("rejects untrusted markup in token hashes", async () => {
    expect((await GET(new NextRequest(url + "?token_hash=%3Cimg%3E&type=signup"))).status).toBe(303);
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
