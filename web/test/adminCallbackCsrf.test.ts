import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser, exchange, verifyOtp, signOut, createClient } = vi.hoisted(() => ({
  getUser: vi.fn(), exchange: vi.fn(), verifyOtp: vi.fn(), signOut: vi.fn(), createClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: createClient }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key" }));
vi.mock("@/lib/adminAccess", () => ({ isAdmin: (email: string) => email === "owner@example.com" }));
vi.mock("@/lib/authFeedback", () => ({ classifyAuthFailure: () => "expired_link" }));
import { GET, POST } from "../app/(admin)/admin/auth/callback/route";
import config from "../next.config";

const ORIGIN = "https://admin.example.com";
const CALLBACK = `${ORIGIN}/admin/auth/callback`;
const HASH = "a".repeat(64);

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { email: "owner@example.com", email_confirmed_at: "2026-11-02" } }, error: null });
  createClient.mockImplementation((_url, _key, options) => {
    const session = async () => {
      options.cookies.setAll([{ name: "sb-test-auth-token", value: "new-test-session", options: { path: "/" } }]);
      return { error: null };
    };
    exchange.mockImplementation(session);
    verifyOtp.mockImplementation(session);
    signOut.mockImplementation(async () => {
      options.cookies.setAll([{ name: "sb-test-auth-token", value: "", options: { path: "/", maxAge: 0 } }]);
      return { error: null };
    });
    return { auth: { exchangeCodeForSession: exchange, verifyOtp, getUser, signOut } };
  });
});

async function confirmationFor(query: string) {
  const page = await GET(new NextRequest(`${CALLBACK}?${query}`));
  const csrf = page.cookies.get("kym-admin-email-csrf")?.value ?? "";
  return { page, csrf };
}

function post(body: Record<string, string>, headers: Record<string, string>) {
  return POST(new NextRequest(CALLBACK, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(body),
  }));
}

describe("admin email-link callback (login CSRF)", () => {
  it("never opens a session from a GET email link: it asks the browser to confirm first", async () => {
    const { page, csrf } = await confirmationFor(`token_hash=${HASH}&type=magiclink`);
    expect(page.status).toBe(200);
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(page.cookies.get("sb-test-auth-token")).toBeUndefined();
    expect(csrf).toMatch(/^[0-9a-f]{64}$/);
    const html = await page.text();
    expect(html).toContain('action="/admin/auth/callback"');
    expect(html).toContain(`value="${HASH}"`);
    expect(page.headers.get("cache-control")).toBe("no-store");
  });

  it("serves the page with the headers configured for its path, whichever layer the host lets win", async () => {
    const { page } = await confirmationFor(`token_hash=${HASH}&type=magiclink`);
    // The built-in server keeps the configured header over the route's own; Vercel keeps the route's.
    const rule = (await config.headers!()).find((entry) => entry.source === "/admin/auth/callback");
    expect(rule?.headers.map((h) => h.key).sort()).toEqual(["Content-Security-Policy", "Referrer-Policy"]);
    for (const { key, value } of rule!.headers) expect(page.headers.get(key)).toBe(value);
    // "no-referrer" would make the browser post the form with "Origin: null", which the next test refuses.
    expect(page.headers.get("referrer-policy")).toBe("strict-origin");
  });

  it("refuses the opaque origin a browser sends from a no-referrer page, so the page must never be served that way", async () => {
    const { csrf } = await confirmationFor(`token_hash=${HASH}&type=magiclink`);
    const response = await post({ token_hash: HASH, type: "magiclink", csrf },
      { origin: "null", "sec-fetch-site": "same-origin", cookie: `kym-admin-email-csrf=${csrf}` });
    expect(response.headers.get("location")).toContain("/admin/login?error=expired_link");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("signs an administrator in after a same-origin POST that carries the matching token", async () => {
    const { csrf } = await confirmationFor(`token_hash=${HASH}&type=magiclink`);
    const response = await post({ token_hash: HASH, type: "magiclink", csrf },
      { origin: ORIGIN, "sec-fetch-site": "same-origin", cookie: `kym-admin-email-csrf=${csrf}` });
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: HASH, type: "magiclink" });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/admin`);
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("new-test-session");
    expect(response.cookies.get("kym-admin-email-csrf")?.maxAge).toBe(0);
  });

  it("refuses a cross-site POST, a missing token and a token that does not match the cookie", async () => {
    const { csrf } = await confirmationFor(`token_hash=${HASH}&type=magiclink`);
    const attempts = [
      post({ token_hash: HASH, type: "magiclink", csrf },
        { origin: "https://evil.example", "sec-fetch-site": "cross-site", cookie: `kym-admin-email-csrf=${csrf}` }),
      post({ token_hash: HASH, type: "magiclink" },
        { origin: ORIGIN, "sec-fetch-site": "same-origin", cookie: `kym-admin-email-csrf=${csrf}` }),
      post({ token_hash: HASH, type: "magiclink", csrf: "b".repeat(64) },
        { origin: ORIGIN, "sec-fetch-site": "same-origin", cookie: `kym-admin-email-csrf=${csrf}` }),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.headers.get("location")).toContain("/admin/login?error=expired_link");
    }
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects malformed token hashes and email types before rendering anything", async () => {
    for (const query of ["token_hash=%3Cscript%3E&type=magiclink", `token_hash=${HASH}&type=signup`]) {
      const response = await GET(new NextRequest(`${CALLBACK}?${query}`));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toContain("error=expired_link");
    }
  });

  it("does not leave a non-administrator signed in on the admin host", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ordinary@example.com", email_confirmed_at: "2026-11-02" } }, error: null });
    const response = await GET(new NextRequest(`${CALLBACK}?code=one-time-code`));
    expect(response.headers.get("location")).toContain("denied=1");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(response.cookies.get("sb-test-auth-token")?.maxAge).toBe(0);
  });
});
