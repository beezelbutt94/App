import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser, exchange, verifyOtp, createClient } = vi.hoisted(() => ({
  getUser: vi.fn(), exchange: vi.fn(), verifyOtp: vi.fn(), createClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: createClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key" }));
import { GET } from "../app/(bg)/app/auth/callback/route";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  createClient.mockImplementation((_url, _key, options) => {
    const setSession = async () => {
      options.cookies.setAll([{ name: "sb-session", value: "new-session", options: { path: "/", httpOnly: true } }]);
      return { error: null };
    };
    exchange.mockImplementation(setSession);
    verifyOtp.mockImplementation(setSession);
    return { auth: { exchangeCodeForSession: exchange, verifyOtp, getUser } };
  });
});

describe("user email verification callback", () => {
  it("exchanges a PKCE code and retains the session cookie", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=pkce-code"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app");
    expect(response.cookies.get("sb-session")?.value).toBe("new-session");
    expect(exchange).toHaveBeenCalledWith("pkce-code");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("verifies a signup confirmation token hash", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=hash&type=email"));
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "hash", type: "email" });
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app");
    expect(response.cookies.get("sb-session")?.value).toBe("new-session");
  });

  it("sends password recovery tokens only to the reset page", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=recovery-hash&type=recovery"));
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "recovery-hash", type: "recovery" });
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app/password-reset");
  });

  it("rejects unknown OTP types without calling Supabase", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=hash&type=admin"));
    expect(response.headers.get("location")).toContain("error=expired_link");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(exchange).not.toHaveBeenCalled();
  });

  it("rejects conflicting credentials instead of guessing a flow", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=abc&token_hash=hash&type=email"));
    expect(response.headers.get("location")).toContain("error=expired_link");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(exchange).not.toHaveBeenCalled();
  });

  it("shows expired link after Supabase verification fails and does not expose the token", async () => {
    verifyOtp.mockResolvedValueOnce({ error: { message: "Token has expired" } });
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=secret-hash&type=email"));
    expect(response.headers.get("location")).toContain("error=expired_link");
    expect(response.headers.get("location")).not.toContain("secret-hash");
  });
});
