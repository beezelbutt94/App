import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DownloadPage } from "../components/DownloadPage";
import { NotFoundContent } from "../components/NotFoundContent";
import { SiteShell } from "../components/SiteShell";
import { GettingStarted } from "../components/GettingStarted";
import { adminUrl } from "../components/FounderAdminLink";
import { APK_SHA256, APK_URL } from "../lib/download";

describe("download page", () => {
  it("offers the signed APK with version, checksum and a QR code, in both languages", async () => {
    const bg = renderToStaticMarkup(await DownloadPage({ lang: "bg" }));
    expect(bg).toContain(`href="${APK_URL}"`);
    expect(bg).toContain("Изтегли за Android");
    expect(bg).toContain(APK_SHA256);
    expect(bg).toContain('src="data:image/svg+xml;utf8,');
    const en = renderToStaticMarkup(await DownloadPage({ lang: "en" }));
    expect(en).toContain("Download for Android");
    expect(en).toContain('href="/app"');
  });
  it("opens the web app from both localized page headers", () => {
    const header = (lang: "bg" | "en") => renderToStaticMarkup(createElement(SiteShell, { lang, children: null })).match(/<a[^>]*ks-header-download[^>]*>/)?.[0] ?? "";
    expect(header("bg")).toContain('href="/app"');
    expect(header("bg")).toContain('aria-label="Отвори приложението"');
    expect(header("en")).toContain('href="/app"');
    expect(header("en")).toContain('aria-label="Open the web app"');
  });
  it.each(["bg", "en"] as const)("keeps inbound getting-started anchors and browser actions in %s", (lang) => {
    const html = renderToStaticMarkup(createElement(GettingStarted, { lang }));
    expect(html).toContain('id="download"');
    expect(html).toContain('<a class="btn" href="/app">');
    expect(html).toContain(`href="${lang === "en" ? "/en/app/login" : "/app/login"}"`);
    if (lang === "en") expect(html).not.toContain('href="/app/login"');
    expect(html).not.toContain(APK_URL);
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
  it("keeps lib/download.ts to the constants the APK publication script writes", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../lib/download.ts", import.meta.url), "utf8");
    const exported = [...src.matchAll(/export const (\w+)/g)].map((m) => m[1]).sort();
    // .github/scripts/apk-publication.py rewrites the file with exactly these; anything else is lost on the next APK.
    expect(exported).toEqual(["APK_SHA256", "APK_SIZE_MB", "APK_URL", "APK_VERSION", "PLAY_URL"]);
  });
});
