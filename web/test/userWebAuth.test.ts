import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { exchange, getUser, createClient } = vi.hoisted(() => ({
  exchange: vi.fn(), getUser: vi.fn(), createClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: createClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key" }));
import { GET } from "../app/(bg)/app/auth/callback/route";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "user1", email: "user@example.com" } }, error: null });
  createClient.mockImplementation((_url, _key, options) => {
    exchange.mockImplementation(async () => {
      options.cookies.setAll([{ name: "sb-test-auth-token", value: "mock-session", options: { path: "/", httpOnly: true } }]);
      return { error: null };
    });
    return { auth: { exchangeCodeForSession: exchange, getUser } };
  });
});

describe("public web app OAuth callback", () => {
  it("exchanges the code, carries session cookies, and redirects to own menus", async () => {
    const res = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=one-time"));
    expect(exchange).toHaveBeenCalledWith("one-time");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://koshiyam.app/app");
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("mock-session");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("permits the dedicated password reset page after verified PKCE exchange", async () => {
    const res = await GET(new NextRequest(
      "https://koshiyam.app/app/auth/callback?code=one-time&next=%2Fapp%2Fpassword-reset",
    ));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://koshiyam.app/app/password-reset");
    expect(exchange).toHaveBeenCalledWith("one-time");
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("mock-session");
  });
  it("permits the English password reset page too", async () => {
    const res = await GET(new NextRequest(
      "https://koshiyam.app/app/auth/callback?code=one-time&next=%2Fen%2Fapp%2Fpassword-reset",
    ));
    expect(res.headers.get("location")).toBe("https://koshiyam.app/en/app/password-reset");
  });
  it("rejects external and relative URL redirects on recovery callback", async () => {
    for (const next of ["https://evil.example", "//evil.example", "/admin", "/app/password-reset/../../admin", "/en/app/password-reset/../../../admin", "/en/app/password-reset?x=1"]) {
      const request = new URL("https://koshiyam.app/app/auth/callback?code=one-time");
      request.searchParams.set("next", next);
      const res = await GET(new NextRequest(request));
      expect(res.headers.get("location")).toBe("https://koshiyam.app/app");
    }
  });
  it("does not permit an injected next URL to redirect outside the website", async () => {
    const res = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=one-time&next=https://bad.test"));
    expect(res.headers.get("location")).toBe("https://koshiyam.app/app");
  });
  it("redirects rejected provider logins to a safe local page", async () => {
    const res = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?error=access_denied"));
    expect(res.headers.get("location")).toContain("/app/login?error=");
    expect(exchange).not.toHaveBeenCalled();
  });
  it("rejects an expired PKCE exchange without leaking the session", async () => {
    exchange.mockImplementationOnce(async () => ({ error: { message: "otp_expired" } }));
    const res = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=expired&next=%2Fapp%2Fpassword-reset"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/app/login?error=expired_link");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("rejects a session whose user cannot be authenticated", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null }, error: { message: "unauthorized" } });
    const res = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=one-time"));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/app/login?error=login_failed");
  });
  it("rejects missing codes", async () => {
    const res = await GET(new NextRequest("https://koshiyam.app/app/auth/callback"));
    expect(res.headers.get("location")).toContain("expired_link");
  });
});
