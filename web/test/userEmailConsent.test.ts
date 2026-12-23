import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { verifyOtp, getUser, exchangeCodeForSession, createServerClient } = vi.hoisted(() => ({
  verifyOtp: vi.fn(), getUser: vi.fn(), exchangeCodeForSession: vi.fn(),
  createServerClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key" }));
vi.mock("@/lib/authFeedback", () => ({ classifyAuthFailure: () => "expired_link" }));
import { GET, POST } from "../app/(bg)/app/auth/callback/route";
import config from "../next.config";

const token = "a".repeat(64);
const url = `https://koshiyam.app/app/auth/callback?token_hash=${token}&type=signup`;
beforeEach(() => {
  vi.clearAllMocks();
  createServerClient.mockImplementation((_url, _key, opts) => ({
    auth: {
      exchangeCodeForSession,
      verifyOtp: vi.fn(async (data) => {
        verifyOtp(data);
        opts.cookies.setAll([{ name: "sb-session", value: "example", options: { path: "/" } }]);
        return { error: null };
      }),
      getUser: vi.fn(async () => { getUser(); return { data: { user: { id: "u1" } }, error: null }; }),
    },
  }));
});

describe("account confirmation prevents cross-site sign-in CSRF", () => {
  it("does not authenticate from a GET email link and requires a deliberate confirmation", async () => {
    const response = await GET(new NextRequest(url));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("cache-control")).toBe("no-store");
    // "no-referrer" would make the browser post the form below with "Origin: null", which this route refuses.
    expect(response.headers.get("referrer-policy")).toBe("strict-origin");
    // The built-in server keeps the header configured for the path over the route's own; Vercel keeps the route's.
    const rule = (await config.headers!()).find((entry) => entry.source === "/app/auth/callback");
    expect(rule?.headers.map((h) => h.key).sort()).toEqual(["Content-Security-Policy", "Referrer-Policy"]);
    for (const { key, value } of rule!.headers) expect(response.headers.get(key)).toBe(value);
    expect(await response.text()).toContain('method="post"');
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
    expect(response.cookies.get("kym-email-csrf")?.httpOnly).toBe(true);
  });

  it("rejects cross-origin or originless POST without touching authentication", async () => {
    for (const origin of ["https://attacker.example", "null", ""]) {
      const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
      if (origin) headers.origin = origin;
      const response = await POST(new NextRequest("https://koshiyam.app/app/auth/callback", {
        method: "POST", headers, body: new URLSearchParams({ token_hash: token, type: "signup" }),
      }));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toContain("/app/login?error=expired_link");
    }
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("only verifies on a same-origin POST with an explicit confirmation", async () => {
    const entry = await GET(new NextRequest(url));
    const page = await entry.text();
    const csrf = page.match(/name="csrf" value="([0-9a-f]{64})"/)?.[1] ?? "";
    const cookie = entry.cookies.get("kym-email-csrf")?.value ?? "";
    const response = await POST(new NextRequest("https://koshiyam.app/app/auth/callback", {
      method: "POST",
      headers: { origin: "https://koshiyam.app", "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin", cookie: "kym-email-csrf=" + cookie },
      body: new URLSearchParams({ token_hash: token, type: "signup", next: "/app", csrf }),
    }));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://koshiyam.app/app");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: token, type: "signup" });
    expect(response.cookies.get("sb-session")?.value).toBe("example");
  });

  it("refuses malformed and injected tokens rather than interpolating unsafe HTML", async () => {
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?token_hash=%3Cscript%3E&type=signup"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("/app/login?error=expired_link");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("still uses the browser-bound PKCE OAuth code path", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await GET(new NextRequest("https://koshiyam.app/app/auth/callback?code=pkce-code"));
    expect(response.status).toBe(303);
    expect(exchangeCodeForSession).toHaveBeenCalledWith("pkce-code");
  });
});
