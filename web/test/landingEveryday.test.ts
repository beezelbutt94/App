import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Landing } from "../components/Landing";
import { SiteShell } from "../components/SiteShell";

const landing = (lang: "bg" | "en") =>
  renderToStaticMarkup(createElement(Landing, { lang }));
const shell = (lang: "bg" | "en") =>
  renderToStaticMarkup(createElement(SiteShell, { lang, children: createElement("p", null, "Content") }));

describe("Everyday-first landing presentation", () => {
  it("shows real destinations and an explicitly illustrative plan in Bulgarian", () => {
    const html = landing("bg");
    expect(html).toContain("Ко ши ям тази седмица?");
    expect(html).toContain("ДЕМО");
    expect(html).toContain("Илюстрация на интерфейса");
    expect(html).toContain('href="/app"');
    expect(html).toContain('href="/app/login"');
    expect(html).toContain('href="#how"');
    expect(html).toContain('href="#download"');
    expect(html).not.toContain('class="card receipt"');
  });

  it("is equally clear about the web limitation and hypothetical savings in English", () => {
    const html = landing("en");
    expect(html).toContain("What are we eating this week?");
    expect(html).toContain("DEMO");
    expect(html).toContain("New menus are currently created in the Android app");
    expect(html).toContain("not measured KoShiYam outcomes");
  });

  it("provides accessible native mobile navigation without requiring client JS", () => {
    const html = shell("bg");
    expect(html).toContain('class="site-mobile-nav"');
    expect(html).toContain("<summary>Меню</summary>");
    expect(html).toContain('aria-label="Мобилна навигация"');
    expect(html).toContain('href="/app"');
    expect(html).toContain('href="/app/login"');
    expect(html).toContain('href="/#download"');
    expect(html).toContain('href="/en"');
  });

  it("includes English mobile navigation and language switching", () => {
    const html = shell("en");
    expect(html).toContain("Mobile navigation");
    expect(html).toContain("<summary>Menu</summary>");
    expect(html).toContain('href="/en#download"');
    expect(html).toContain('href="/"');
  });
});
