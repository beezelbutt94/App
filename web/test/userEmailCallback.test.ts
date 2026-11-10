import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser, exchangeCodeForSession, verifyOtp, createServerClient } = vi.hoisted(() => ({
  getUser: vi.fn(), exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), createServerClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "test-public-key" }));
vi.mock("@/lib/authFeedback", () => ({ classifyAuthFailure: () => "expired_link" }));
import { GET, POST } from "../app/(bg)/app/auth/callback/route";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  createServerClient.mockImplementation((_url, _key, opts) => {
    const withSession = async () => {
      opts.cookies.setAll([{ name: "sb-test-auth-token", value: "test-session", options: { path: "/" } }]);
      return { error: null };
    };
    exchangeCodeForSession.mockImplementation(withSession);
    verifyOtp.mockImplementation(withSession);
    return { auth: { getUser, exchangeCodeForSession, verifyOtp } };
  });
});

describe("user email confirmation callback", () => {
  it("preserves the existing PKCE exchange and cookie handoff", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=one-time"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("one-time");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("test-session");
  });

  it("renders consent on email verification GET without signing in", async () => {
    const token = "b".repeat(64);
    const response = await GET(new NextRequest(`https://koshiyam.app/app/auth/callback?token_hash=${token}&type=signup`));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('method="post"');
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(response.cookies.get("kym-email-csrf")?.httpOnly).toBe(true);
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("allows recovery only after same-origin confirmation, and only to reset page", async () => {
    const token = "b".repeat(64);
    const link = await GET(new NextRequest(`https://koshiyam.app/app/auth/callback?token_hash=${token}&type=recovery&next=%2Fapp%2Fpassword-reset`));
    expect(link.status).toBe(200);
    const html = await link.text();
    const csrf = html.match(/name="csrf" value="([0-9a-f]{64})"/)?.[1] ?? "";
    expect(verifyOtp).not.toHaveBeenCalled();
    const response = await POST(new NextRequest("https://koshiyam.app/app/auth/callback", {
      method: "POST",
      headers: { origin: "https://koshiyam.app", cookie: "kym-email-csrf=" + link.cookies.get("kym-email-csrf")?.value, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token_hash: token, type: "recovery", next: "/app/password-reset", csrf }),
    }));
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app/password-reset");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: token, type: "recovery" });
  });

  it("accepts Supabase SHA-224 and pkce-prefixed confirmation links without verifying on GET", async () => {
    for (const hash of ["a".repeat(56), "b".repeat(64), "pkce_" + "c".repeat(56), "pkce_" + "d".repeat(64)]) {
      const response = await GET(new NextRequest(
        "https://koshiyam.app/app/auth/callback?token_hash=" + hash + "&type=signup"));
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('name="token_hash" value="' + hash + '"');
      expect(verifyOtp).not.toHaveBeenCalled();
    }
  });

  it("rejects unrecognized types and injected next routes without exchanging credentials", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=test-hash&type=admin&next=https%3A%2F%2Fevil.test"));
    expect(response.headers.get("location")).toContain("/app/login?error=expired_link");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("returns an expired-link error for a failed OTP verification", async () => {
    verifyOtp.mockResolvedValueOnce({ error: { message: "Token has expired", code: "otp_expired" } });
    const link = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=" + "f".repeat(64) + "&type=email"));
    const html = await link.text();
    const csrf = html.match(/name="csrf" value="([0-9a-f]{64})"/)?.[1] ?? "";
    const response = await POST(new NextRequest("https://koshiyam.app/app/auth/callback", {
      method: "POST",
      headers: { origin: "https://koshiyam.app", cookie: "kym-email-csrf=" + link.cookies.get("kym-email-csrf")?.value, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token_hash: "f".repeat(64), type: "email", csrf }),
    }));
    expect(response.headers.get("location")).toContain("/app/login?error=expired_link");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
