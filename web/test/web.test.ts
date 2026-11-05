import { afterEach, describe, expect, it, vi } from "vitest";
afterEach(() => vi.unstubAllEnvs());
import { adminGate, isProtectedAdminPath } from "../lib/adminAccess";
import { formatBytes, groupErrors, ticketCounts } from "../lib/dashboard";
import { isLegalSlug, LEGAL_DOCS, renderLegal } from "../lib/legal";
import { routeFor } from "../lib/routing";
import { estimateSavings, formatEur, PLAN_PER_WEEK } from "../lib/savings";

describe("routeFor", () => {
  it("serves the public APK and its provenance without an admin session on every host", () => {
    for (const host of ["koshiyam-web.vercel.app", "koshiyam.app", "www.koshiyam.app", "admin.viraltrending.online", "viraltrending.online"]) {
      expect(routeFor(host, "/download/koshiyam.apk")).toEqual({ kind: "next" });
      expect(routeFor(host, "/download/koshiyam.json")).toEqual({ kind: "next" });
    }
    for (const path of ["/download/koshiyam.apk", "/download/koshiyam.json", "/download/private", "/app/login"]) {
      expect(routeFor("admin.koshiyam.app", path)).toEqual({ kind: "not_found" });
    }
  });
  it("serves the admin app at the root of the admin host", () => {
    expect(routeFor("admin.koshiyam.app", "/")).toEqual({ kind: "rewrite", path: "/admin" });
    expect(routeFor("admin.koshiyam.app", "/login")).toEqual({ kind: "rewrite", path: "/admin/login" });
    expect(routeFor("admin.koshiyam.app", "/admin/auth/callback")).toEqual({ kind: "next" });
  });
  it("rejects forged admin hostnames and production previews", () => {
    expect(routeFor("admin.attacker.example", "/admin")).toEqual({ kind: "not_found" });
    expect(routeFor("koshiyam-web.vercel.app", "/admin")).toEqual({ kind: "not_found" });
    expect(routeFor("admin.koshiyam.app", "/login")).toEqual({ kind: "rewrite", path: "/admin/login" });
  });
  it("hides /admin on the public site but not in local development", () => {
    expect(routeFor("koshiyam.app", "/admin")).toEqual({ kind: "not_found" });
    expect(routeFor("www.koshiyam.app", "/admin/login")).toEqual({ kind: "not_found" });
    expect(routeFor("localhost:3000", "/admin")).toEqual({ kind: "next" });
  });
  it("passes public pages through", () => {
    expect(routeFor("koshiyam.app", "/terms")).toEqual({ kind: "next" });
    expect(routeFor("koshiyam.app", "/en/privacy")).toEqual({ kind: "next" });
  });
});

describe("legal documents", () => {
  it("recognises only the published slugs", () => {
    expect(isLegalSlug("terms")).toBe(true);
    expect(isLegalSlug("constructor")).toBe(false);
    expect(isLegalSlug("../secrets")).toBe(false);
  });
  it("renders every document in both languages with site-relative links", async () => {
    for (const lang of ["bg", "en"] as const) {
      for (const slug of Object.keys(LEGAL_DOCS) as (keyof typeof LEGAL_DOCS)[]) {
        const { title, html } = await renderLegal(lang, slug);
        expect(title.length).toBeGreaterThan(3);
        expect(html).toContain("<h1");
        for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
          if (href.startsWith("http") || href.startsWith("mailto:") || href.startsWith("#")) continue;
          const doc = lang === "en" ? href.replace(/^\/en\//, "") : href.replace(/^\//, "");
          expect(isLegalSlug(doc), `${lang}/${slug} links to ${href}`).toBe(true);
          if (lang === "en") expect(href.startsWith("/en/")).toBe(true);
        }
      }
    }
  });
});

describe("groupErrors", () => {
  it("groups by fingerprint and keeps the newest message", () => {
    const rows = [
      { id: 3, created_at: "2026-10-27T10:00:00Z", source: "backend", level: "error", route: "/api/plan", message: "new", fingerprint: "a" },
      { id: 2, created_at: "2026-10-27T09:00:00Z", source: "edge", level: "warning", route: null, message: "other", fingerprint: "b" },
      { id: 1, created_at: "2026-10-26T09:00:00Z", source: "backend", level: "fatal", route: "/api/plan", message: "old", fingerprint: "a" },
    ];
    const groups = groupErrors(rows);
    expect(groups.map((g) => g.fingerprint)).toEqual(["a", "b"]);
    expect(groups[0]).toMatchObject({ count: 2, message: "new", level: "fatal", first_seen: "2026-10-26T09:00:00Z", ids: [3, 1] });
  });
});

describe("formatBytes", () => {
  it("uses the largest sensible unit", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(250 * 1024 * 1024)).toBe("250 MB");
    expect(formatBytes(3.2 * 1024 ** 3)).toBe("3.2 GB");
  });
});

describe("ticketCounts", () => {
  it("lists every tag, billing first, including empty ones", () => {
    expect(ticketCounts([{ tag: "bad_recipe" }, { tag: "billing" }, { tag: "bad_recipe" }])).toEqual([
      ["billing", 1], ["bad_recipe", 2], ["store_data", 0], ["app_bug", 0], ["other", 0],
    ]);
  });
});

describe("estimateSavings", () => {
  it("counts 10–20% of the weekly bill and nets out the yearly plan", () => {
    const s = estimateSavings(100);
    expect(s.weeklyLow).toBeCloseTo(10);
    expect(s.weeklyHigh).toBeCloseTo(20);
    expect(s.yearlyHigh).toBeCloseTo(1040);
    expect(s.netWeekly).toBeCloseTo(15 - PLAN_PER_WEEK);
  });
  it("is honest about small bills and bad input", () => {
    expect(estimateSavings(20).netWeekly).toBeLessThan(0);
    expect(estimateSavings(Number.NaN).weeklyHigh).toBe(0);
  });
  it("formats euros per language", () => {
    expect(formatEur(3.846, "en", 2)).toBe("€3.85");
    expect(formatEur(1040, "bg")).toBe("1040 €"); // Bulgarian groups digits only from five up
  });
});

describe("adminGate", () => {
  it("uses database staff grants rather than an email allowlist after rollout", () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    expect(adminGate("/admin", { email: "approved-moderator@example.test", email_confirmed_at: "2026-11-05" })).toBeNull();
    expect(adminGate("/admin", { email: "not-verified@example.test", email_confirmed_at: null })).toBe("/admin/login?denied=1");
    // This is only the proxy prefilter: server components and backend must enforce the role, marker and MFA.
  });

  const admin = { email: "bigar1234@gmail.com", email_confirmed_at: "2026-10-27T19:43:09Z" };
  it("keeps the sign-in flow reachable", () => {
    expect(isProtectedAdminPath("/admin/login")).toBe(false);
    expect(isProtectedAdminPath("/admin/auth/callback")).toBe(false);
    expect(isProtectedAdminPath("/admin/sign-out")).toBe(false);
    expect(isProtectedAdminPath("/terms")).toBe(false);
    expect(isProtectedAdminPath("/admin")).toBe(true);
    expect(isProtectedAdminPath("/admin/loginx")).toBe(true);
  });
  it("sends visitors without an admin session to the sign-in page", () => {
    expect(adminGate("/admin", null)).toBe("/admin/login");
    expect(adminGate("/admin", { email: "someone@example.com", email_confirmed_at: "2026-01-01" })).toBe("/admin/login?denied=1");
    expect(adminGate("/admin", { email: admin.email, email_confirmed_at: null })).toBe("/admin/login?denied=1");
    expect(adminGate("/admin", admin)).toBeNull();
    expect(adminGate("/admin/login", null)).toBeNull();
  });
});

