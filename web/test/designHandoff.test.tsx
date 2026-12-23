import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/recipes" }));
const { AppShell } = await import("../components/AppShell");
const { HelpPage } = await import("../components/HelpPage");

const css = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");

describe("design foundations", () => {
  it("defines the design colours, focus outline, radii and display type once", () => {
    for (const token of ["--ks-paper:#f5f6ef", "--ks-surface:#ffffff", "--ks-ink:#17362e", "--ks-muted:#5a6e63", "--ks-green:#123b30",
      "--ks-lime:#c8e58a", "--ks-soft:#e8efdb", "--ks-amber:#f4e0b6", "--ks-line:#dce3d9", "--ks-focus:#123b30",
      "--ks-r-control:12px", "--ks-r-surface:20px", "--ks-r-hero:26px"]) expect(css).toContain(token);
    expect(css).toContain(":focus-visible { outline:3px solid var(--ks-focus)");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toMatch(/h1,h2 \{ font-family:var\(--ks-display\)/);
    expect(css).toContain(".ks-eyebrow::before");
    // The old sea-green palette is gone from the editorial rules.
    expect(css.split("Design foundations (KoShiYam design review")[1]).not.toMatch(/#15594e|#17483a|#5d7568/i);
  });
});

describe("workspace navigation", () => {
  it("marks the current page and keeps the tools, help and sign-out", () => {
    const html = renderToStaticMarkup(createElement(AppShell, { children: createElement("h1", null, "Рецепти") }));
    expect(html).toMatch(/<a[^>]*href="\/app\/recipes"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/app\/recipes"/);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('href="/help"');
    expect(html).toContain('class="app-layout"');
    expect(html).toContain('action="/app/sign-out"');
  });
});

describe("help page", () => {
  it("answers account, billing, menu, Android and allergy questions in both languages", () => {
    const bg = renderToStaticMarkup(createElement(HelpPage, { lang: "bg" }));
    for (const id of ["start", "account", "menu", "shopping", "billing", "android", "safety"]) expect(bg).toContain(`id="${id}"`);
    expect(bg).toContain("Забравена парола?");
    expect(bg).toContain('href="/disclaimer"');
    const en = renderToStaticMarkup(createElement(HelpPage, { lang: "en" }));
    expect(en).toContain("Forgot your password?");
    expect(en).toContain('href="/en/download"');
    expect(en.match(/<h1/g)).toHaveLength(1);
  });
  it("describes the list as the recipes' ingredients and says once what was removed", () => {
    for (const [lang, title, removed] of [
      ["bg", "Списък за пазаруване", "Къде са цените, магазините и брошурите?"],
      ["en", "Shopping list", "Where are the prices, shops and brochures?"],
    ] as const) {
      const html = renderToStaticMarkup(createElement(HelpPage, { lang }));
      expect(html).toContain(`<summary>${removed}</summary>`);
      expect(html).toContain(title);
      // Outside that one answer the page promises no prices, budget, shops, offers, packs or pantry.
      const rest = html.replace(new RegExp(`<details><summary>${removed.replace("?", "\\?")}</summary>.*?</details>`), "");
      expect(rest).not.toContain(removed);
      expect(rest.match(/цен[аи]|бюджет|магазин|брошур|промоци|оферт|опаковк|вкъщи|price|budget|\bshops\b|\bstores?\b|brochure|offer|whole packs|at home/gi)).toBeNull();
      for (const link of [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])) expect(link).not.toMatch(/cards|#pantry|#budget|broshuri|brochures/);
    }
  });
});
