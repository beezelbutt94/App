import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser, exchange, verifyOtp, signOut, createClient } = vi.hoisted(() => ({
  getUser: vi.fn(), exchange: vi.fn(), verifyOtp: vi.fn(), signOut: vi.fn(), createClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: createClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key" }));
vi.mock("@/lib/adminAccess", () => ({ isAdmin: (email: string) => email === "owner@example.com" }));
vi.mock("@/lib/authFeedback", () => ({ classifyAuthFailure: () => "expired_link" }));
import { GET } from "../app/(admin)/admin/auth/callback/route";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { email: "owner@example.com", email_confirmed_at: "2026-11-02" } }, error: null });
  createClient.mockImplementation((_url, _key, options) => {
    exchange.mockImplementation(async () => {
      options.cookies.setAll([
        { name: "sb-test-code-verifier", value: "", options: { maxAge: 0, path: "/" } },
        { name: "sb-test-auth-token", value: "new-test-session", options: { path: "/" } },
      ]);
      return { error: null };
    });
    signOut.mockResolvedValue({ error: null });
    return { auth: { exchangeCodeForSession: exchange, verifyOtp, getUser, signOut } };
  });
});

describe("admin authentication callback cookie propagation", () => {
  it("returns the successful exchange cookies on its dashboard redirect", async () => {
    const response = await GET(new NextRequest("https://admin.example.com/admin/auth/callback?code=one-time-code"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://admin.example.com/admin");
    expect(response.cookies.get("sb-test-code-verifier")?.value).toBe("");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("preserves cookie cleanup when session verification fails after exchange", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: "session expired" } });
    const response = await GET(new NextRequest("https://admin.example.com/admin/auth/callback?code=one-time-code"));
    expect(response.headers.get("location")).toContain("error=login_failed");
    expect(response.cookies.get("sb-test-code-verifier")?.maxAge).toBe(0);
  });
  it("propagates cookie cleanup but expires the new session when an authenticated account is denied admin access", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ordinary@example.com", email_confirmed_at: "2026-11-02" } }, error: null });
    const response = await GET(new NextRequest("https://admin.example.com/admin/auth/callback?code=one-time-code"));
    expect(response.headers.get("location")).toContain("denied=1");
    expect(response.cookies.get("sb-test-code-verifier")?.maxAge).toBe(0);
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("");
    expect(response.cookies.get("sb-test-auth-token")?.maxAge).toBe(0);
  });
  it("expires the denied session even when sign-out cannot reach Supabase", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ordinary@example.com", email_confirmed_at: "2026-11-02" } }, error: null });
    signOut.mockRejectedValue(new Error("network down"));
    const response = await GET(new NextRequest("https://admin.example.com/admin/auth/callback?code=one-time-code"));
    expect(response.headers.get("location")).toContain("denied=1");
    expect(response.cookies.get("sb-test-auth-token")?.maxAge).toBe(0);
  });
});
