import { describe, expect, it } from "vitest";
import { adminGate, isProtectedAdminPath } from "../lib/adminAccess";
import { formatBytes, groupErrors, ticketCounts } from "../lib/dashboard";
import { isLegalSlug, LEGAL_DOCS, renderLegal } from "../lib/legal";
import { routeFor } from "../lib/routing";

describe("routeFor", () => {
  it("serves the public APK and its provenance without an admin session on every host", () => {
    for (const host of ["admin.koshiyam.app", "koshiyam-web.vercel.app", "koshiyam.app", "www.koshiyam.app", "admin.viraltrending.online", "viraltrending.online"]) {
      expect(routeFor(host, "/download/koshiyam.apk")).toEqual({ kind: "next" });
      expect(routeFor(host, "/download/koshiyam.json")).toEqual({ kind: "next" });
    }
    expect(routeFor("admin.koshiyam.app", "/download/private")).toEqual({ kind: "rewrite", path: "/admin/download/private" });
  });
  it("serves the admin app at the root of the admin host", () => {
    expect(routeFor("admin.koshiyam.app", "/")).toEqual({ kind: "rewrite", path: "/admin" });
    expect(routeFor("admin.koshiyam.app", "/login")).toEqual({ kind: "rewrite", path: "/admin/login" });
    expect(routeFor("admin.koshiyam.app", "/admin/auth/callback")).toEqual({ kind: "next" });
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
  it("answers 404, not a server error, for paths with a backslash", () => {
    // Production logged HTTP 500 (MODULE_NOT_FOUND) for these scanner paths on 3 Dec 2026.
    for (const path of ["/en%5C", "/%5C%5C%5C", "/forum%5C", "/blog%5c", "/en/blog%5C", "/media\\"]) {
      expect(routeFor("koshiyam.app", path)).toEqual({ kind: "not_found" });
      expect(routeFor("admin.koshiyam.app", path)).toEqual({ kind: "not_found" });
    }
    expect(routeFor("koshiyam.app", "/download/koshiyam.apk%5C")).toEqual({ kind: "not_found" });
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
  it("describes a menu and recipe service: prices, shops and the budget appear only in the note that they were removed", async () => {
    const plain = async (lang: "bg" | "en", slug: keyof typeof LEGAL_DOCS) =>
      (await renderLegal(lang, slug)).html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const promised = /актуалните цени|ориентировъчни цени|точните им цени|съставки и цени|спестеното от промоции|ценови данни|Колко струва|когато бюджетът позволява|бюджета ви|current prices|price estimates|estimated prices|exact prices|lists with prices|savings from promotions|price data|when your budget allows|household size and budget/i;
    for (const lang of ["bg", "en"] as const) {
      const terms = await plain(lang, "terms"), privacy = await plain(lang, "privacy"), eula = await plain(lang, "eula");
      for (const [name, text] of [["terms", terms], ["privacy", privacy], ["eula", eula]] as const) {
        expect(text.match(promised), `${lang}/${name}`).toBeNull();
        // The published Android app still has the old screens, and every changed document says so.
        expect(text, `${lang}/${name}`).toContain("1.4.0");
      }
      expect(terms).toContain(lang === "bg" ? "Услугата вече не показва цени, промоции, брошури и магазини" : "The Service no longer shows prices, promotions, brochures or stores");
      expect(privacy).toContain(lang === "bg" ? "Сайтът вече не събира такива данни." : "The website no longer collects such data.");
      expect(privacy).toContain(lang === "bg" ? "поискате да ги изтрием" : "ask us to delete them");
      expect(privacy).not.toContain("Railway");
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

describe("adminGate", () => {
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

