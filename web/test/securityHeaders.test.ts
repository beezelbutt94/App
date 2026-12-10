import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import config from "../next.config";

async function siteHeaders(): Promise<Map<string, string>> {
  const rules = await config.headers!();
  const site = rules.find((rule) => rule.source === "/:path*");
  if (!site) throw new Error("site-wide header rule missing");
  return new Map(site.headers.map((h) => [h.key, h.value]));
}

describe("site-wide security headers", () => {
  it("lets this site (and only this site) ask for the location used by onboarding's store search", async () => {
    const onboarding = readFileSync(join(__dirname, "..", "components", "Onboarding.tsx"), "utf8");
    expect(onboarding).toContain("navigator.geolocation.getCurrentPosition");
    const policy = (await siteHeaders()).get("Permissions-Policy") ?? "";
    expect(policy).toMatch(/(?:^|,\s*)geolocation=\(self\)(?:,|$)/);
    expect(policy).not.toMatch(/geolocation=\(\)/);
    expect(policy).not.toMatch(/geolocation=\*/);
  });

  it("keeps camera and microphone switched off and framing denied", async () => {
    const headers = await siteHeaders();
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Permissions-Policy")).toContain("microphone=()");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });
});

describe("email-link confirmation pages", () => {
  // A browser posts a form from a page served with "no-referrer" with "Origin: null" (Fetch standard, and
  // measured in Chromium), and both callbacks refuse any Origin but this site's: the link could never be confirmed.
  it.each(["/admin/auth/callback", "/app/auth/callback"])(
    "%s gets a script-free policy and a referrer policy that keeps Origin on its own form, after the site-wide rule",
    async (path) => {
      const rules = await config.headers!();
      const site = rules.findIndex((rule) => rule.source === "/:path*");
      const page = rules.findIndex((rule) => rule.source === path);
      expect(page).toBeGreaterThan(site);
      const headers = new Map(rules[page].headers.map((h) => [h.key, h.value]));
      const csp = headers.get("Content-Security-Policy") ?? "";
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("form-action 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toContain("script-src");
      // Never the page address (it holds the one-time token), and never "no-referrer".
      expect(headers.get("Referrer-Policy")).toBe("strict-origin");
    });
});

describe("content security policy", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("lets the browser reach the production Supabase project by default", async () => {
    const csp = (await siteHeaders()).get("Content-Security-Policy") ?? "";
    expect(csp).toContain("connect-src 'self' https://vrmcostsvticqtyqycky.supabase.co wss://vrmcostsvticqtyqycky.supabase.co");
  });

  it("follows NEXT_PUBLIC_SUPABASE_URL, so a staging project's sign-in is not blocked", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://stagingref.supabase.co");
    vi.resetModules();
    const staged = (await import("../next.config")).default;
    const site = (await staged.headers!()).find((rule) => rule.source === "/:path*")!;
    const csp = site.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("connect-src 'self' https://stagingref.supabase.co wss://stagingref.supabase.co");
    expect(csp).not.toContain("vrmcostsvticqtyqycky");
  });
});
