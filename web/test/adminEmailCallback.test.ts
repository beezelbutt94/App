import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({ verify: vi.fn(), user: vi.fn(), signOut: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: (_url: string, _key: string, options: { cookies: { setAll: (items: unknown[]) => void } }) => {
  m.verify.mockImplementation(async () => {
    options.cookies.setAll([{ name: "sb-test-auth-token", value: "new-session", options: { path: "/" } }]);
    return { error: null };
  });
  return { auth: { verifyOtp: m.verify, getUser: m.user, signOut: m.signOut } };
} }));
vi.mock("@/lib/config", () => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "test-public" }));
vi.mock("@/lib/adminAccess", () => ({ isAdmin: (email: string) => email === "owner@example.invalid" }));
import * as callback from "../app/(admin)/admin/auth/callback/route";
const origin = "https://admin.example.test";
const token = "a".repeat(64);
const entry = () => callback.GET(new NextRequest(`${origin}/admin/auth/callback?token_hash=${token}&type=magiclink`));
beforeEach(() => {
  vi.clearAllMocks();
  m.user.mockResolvedValue({ data: { user: { email: "owner@example.invalid", email_confirmed_at: "2026-11-01" } }, error: null });
  m.signOut.mockResolvedValue({ error: null });
});

describe("admin email-link confirmation", () => {
  async function post(options: { origin?: string; csrf?: string; cookie?: boolean; type?: string } = {}) {
    const confirmation = await entry();
    const csrf = confirmation.cookies.get("kym-admin-email-csrf")!.value;
    const form = new URLSearchParams({ token_hash: token, type: options.type ?? "magiclink", csrf: options.csrf ?? csrf });
    return callback.POST(new NextRequest(`${origin}/admin/auth/callback`, {
      method: "POST", body: form,
      headers: { origin: options.origin ?? origin, "sec-fetch-site": "same-origin",
        ...(options.cookie === false ? {} : { cookie: `kym-admin-email-csrf=${csrf}` }) },
    }));
  }
  it("GET renders confirmation without exchanging or installing a session", async () => {
    const response = await entry();
    expect(response.status).toBe(200);
    expect(m.verify).not.toHaveBeenCalled();
    expect(await response.text()).toContain('action="/admin/auth/callback"');
    expect(response.cookies.get("sb-test-auth-token")).toBeUndefined();
    expect(response.cookies.get("kym-admin-email-csrf")?.httpOnly).toBe(true);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("rejects malformed token content without reflecting markup", async () => {
    const response = await callback.GET(new NextRequest(`${origin}/admin/auth/callback?token_hash=%22%3E%3Cscript%3E&type=magiclink`));
    expect(response.status).toBe(303);
    expect(m.verify).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain("<script>");
  });
  it.each(["email", "magiclink", "recovery"])("confirms a browser-owned %s link and clears the confirmation cookie", async type => {
    const response = await post({ type });
    expect(response.headers.get("location")).toBe(`${origin}/admin`);
    expect(m.verify).toHaveBeenCalledWith({ token_hash: token, type });
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("new-session");
    expect(response.cookies.get("kym-admin-email-csrf")?.maxAge).toBe(0);
  });
  it.each([{ origin: "https://evil.example" }, { origin: "null" }, { csrf: "b".repeat(64) }, { cookie: false }])("rejects an unowned confirmation %j", async options => {
    const response = await post(options);
    expect(response.headers.get("location")).toContain("error=expired_link");
    expect(m.verify).not.toHaveBeenCalled();
    expect(response.cookies.get("sb-test-auth-token")).toBeUndefined();
  });
  it("does not install an ordinary user's session even if server revocation fails", async () => {
    m.user.mockResolvedValue({ data: { user: { email: "ordinary@example.invalid", email_confirmed_at: "2026-11-01" } }, error: null });
    m.signOut.mockRejectedValue(new Error("network unavailable"));
    const response = await post();
    expect(response.headers.get("location")).toContain("denied=1");
    expect(response.cookies.get("sb-test-auth-token")?.value).toBe("");
    expect(response.cookies.get("sb-test-auth-token")?.maxAge).toBe(0);
  });
});
