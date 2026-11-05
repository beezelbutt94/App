import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser, exchangeCodeForSession, verifyOtp, createServerClient } = vi.hoisted(() => ({
  getUser: vi.fn(), exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), createServerClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "test-public-key" }));
vi.mock("@/lib/authFeedback", () => ({ classifyAuthFailure: () => "expired_link" }));
import { GET } from "../app/(bg)/app/auth/callback/route";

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

  it("accepts a token_hash only for known email verification types", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=test-hash&type=signup"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "test-hash", type: "signup" });
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("test-session");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("allows password reset only to the dedicated reset page", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=test-hash&type=recovery&next=%2Fapp%2Fpassword-reset"));
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app/password-reset");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "test-hash", type: "recovery" });
  });

  it("rejects unrecognized types and injected next routes without exchanging credentials", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=test-hash&type=admin&next=https%3A%2F%2Fevil.test"));
    expect(response.headers.get("location")).toContain("/app/login?error=expired_link");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("returns an expired-link error for a failed OTP verification", async () => {
    verifyOtp.mockResolvedValueOnce({ error: { message: "Token has expired", code: "otp_expired" } });
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=expired&type=email"));
    expect(response.headers.get("location")).toContain("/app/login?error=expired_link");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
