import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/recipes" }));
const { AppShell } = await import("../components/AppShell");
const { HelpPage } = await import("../components/HelpPage");

const css = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");

describe("design handoff foundations", () => {
  it("defines the handoff colours, focus outline, radii and display type once", () => {
    for (const token of ["--ks-paper:#f7f4eb", "--ks-surface:#fffcf6", "--ks-ink:#222e24", "--ks-muted:#526052", "--ks-green:#233d2c",
      "--ks-lime:#ddeb9d", "--ks-soft:#e8eee0", "--ks-amber:#f4e0b6", "--ks-line:#deded1", "--ks-focus:#9f531f",
      "--ks-r-control:12px", "--ks-r-surface:20px", "--ks-r-hero:26px"]) expect(css).toContain(token);
    expect(css).toContain(":focus-visible { outline:3px solid var(--ks-focus)");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toMatch(/h1,h2 \{ font-family:var\(--ks-display\)/);
    // The old sea-green palette is gone from the editorial rules.
    expect(css.split("Design handoff 11 Nov 2026")[1]).not.toMatch(/#15594e|#17483a|#5d7568/i);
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
});
