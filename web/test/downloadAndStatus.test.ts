import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DownloadPage } from "../components/DownloadPage";
import { NotFoundContent } from "../components/NotFoundContent";
import { SiteShell } from "../components/SiteShell";
import { adminUrl } from "../components/FounderAdminLink";
import { APK_SHA256, APK_URL } from "../lib/download";

describe("download page", () => {
  it.each(["bg", "en"] as const)("explains browser installation in %s", (lang) => {
    const html = renderToStaticMarkup(createElement(DownloadPage, { lang }));
    expect(html).toContain('href="/app"');
    expect(html).toContain("Safari");
    expect(html).toContain("Chrome");
    expect(html).not.toContain(APK_URL);
    expect(html).not.toMatch(/\.apk|Google Play/);
  });
  it("links the install guide from both headers", () => {
    const header = (lang: "bg" | "en") => renderToStaticMarkup(createElement(SiteShell, { lang, children: null })).match(/<a[^>]*ks-header-download[^>]*>/)?.[0] ?? "";
    expect(header("bg")).toContain('href="/download"');
    expect(header("en")).toContain('href="/en/download"');
  });
});

describe("status pages and admin link", () => {
  it("renders a helpful 404 with one main heading", () => {
    const html = renderToStaticMarkup(createElement(NotFoundContent, { lang: "bg" }));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('href="/download"');
    expect(renderToStaticMarkup(createElement(NotFoundContent, { lang: "en", secondary: true }))).not.toContain("<h1");
  });
  it("sends the founder to the admin host in production and to /admin on previews", () => {
    expect(adminUrl("koshiyam.app")).toBe("https://admin.koshiyam.app");
    expect(adminUrl("www.koshiyam.app")).toBe("https://admin.koshiyam.app");
    expect(adminUrl("koshiyam-web-git-x.vercel.app")).toBe("/admin");
    expect(adminUrl("localhost")).toBe("/admin");
    expect(adminUrl("koshiyam.app.evil.example")).toBe("/admin");
  });
});

describe("generated APK facts", () => {
  it("retains the versioned direct URL and matching checksum for existing clients", () => {
    expect(APK_SHA256).toMatch(/^[a-f0-9]{64}$/);
    expect(APK_URL).toBe(`/download/koshiyam.apk?v=${APK_SHA256}`);
  });
  it("keeps lib/download.ts to the constants the APK publication script writes", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../lib/download.ts", import.meta.url), "utf8");
    const exported = [...src.matchAll(/export const (\w+)/g)].map((m) => m[1]).sort();
    // .github/scripts/apk-publication.py rewrites the file with exactly these; anything else is lost on the next APK.
    expect(exported).toEqual(["APK_SHA256", "APK_SIZE_MB", "APK_URL", "APK_VERSION", "PLAY_URL"]);
  });
});
