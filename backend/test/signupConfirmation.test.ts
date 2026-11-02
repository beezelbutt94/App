import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const account = { email: "new@example.com", password: "Kartof1!", locale: "en" as const, termsVersion: "1.0" };
let requests: { url: string; body: Record<string, unknown>; key: string | null }[];

beforeEach(() => {
  vi.resetModules();
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "server-test-key-without-real-access",
    SUPABASE_ANON_KEY: "public-test-key-without-real-access",
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "test-cron-secret-long-enough",
  })) vi.stubEnv(key, value);
  requests = [];
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function respond(body: object, status = 200) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init.body)), key: new Headers(init.headers).get("apikey") });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" } });
  }));
}

describe("signup confirmation ownership", () => {
  it("requests a confirmation through public signup without confirming the email or issuing a session", async () => {
    respond({ id: "pending-user", email: account.email, confirmation_sent_at: "2026-11-02T00:00:00Z", identities: [{}] });
    const { createAccount } = await import("../src/signup.js");
    await expect(createAccount(account)).resolves.toBe("confirmation_required");
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe("https://example.supabase.co/auth/v1/signup?redirect_to=koshiyam%3A%2F%2Fauth");
    expect(requests[0]!.body).toMatchObject({ email: account.email, password: account.password, data: { locale: "en", terms_version: "1.0" } });
    expect(requests[0]!.body).not.toHaveProperty("email_confirm");
    expect(requests[0]!.key).toBe("public-test-key-without-real-access");
  });

  it("never changes a pending account's password through the admin API on an existing-email response", async () => {
    respond({ code: "email_exists", msg: "User already registered" }, 422);
    const { createAccount } = await import("../src/signup.js");
    await expect(createAccount(account)).resolves.toBe("confirmation_required");
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toContain("/auth/v1/signup?");
  });

  it("does not claim delivery when the mail sender fails or is rate limited", async () => {
    respond({ code: "over_email_send_rate_limit", msg: "Email rate limit exceeded" }, 429);
    const { createAccount } = await import("../src/signup.js");
    await expect(createAccount(account)).rejects.toMatchObject({ status: 429, code: "rate_limited" });
    respond({ code: "unexpected_failure", msg: "Error sending confirmation email" }, 500);
    await expect(createAccount(account)).rejects.toMatchObject({ status: 503, code: "signup_unavailable" });
  });
  it("never falls back to a service key when a different project lacks its public key", async () => {
    vi.stubEnv("SUPABASE_ANON_KEY", "");
    respond({});
    const { createAccount } = await import("../src/signup.js");
    await expect(createAccount(account)).rejects.toThrow("SUPABASE_ANON_KEY is required");
    expect(requests).toHaveLength(0);
  });
});
