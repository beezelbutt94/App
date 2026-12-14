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
    // Botanical terracotta palette: cream paper, warm charcoal ink, terracotta actions, sage accents.
    for (const token of ["--ks-paper:#f6eee3", "--ks-surface:#fffbf5", "--ks-ink:#2b2522", "--ks-muted:#6e625a", "--ks-green:#b4512c",
      "--ks-lime:#f4dcc9", "--ks-soft:#efe4d4", "--ks-amber:#f1dcc0", "--ks-line:#e6d9c8", "--ks-focus:#3e5c4b",
      "--ks-terracotta:#c85a32", "--ks-sage-deep:#3e5c4b", "--ks-charcoal:#2b2522",
      "--ks-r-control:12px", "--ks-r-surface:20px", "--ks-r-hero:26px"]) expect(css).toContain(token);
    expect(css).toContain('--ks-display:"Playfair Display Variable"');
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
});
