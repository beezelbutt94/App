import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppOverviewNav from "../components/AppOverviewNav";

describe("Authenticated application quick navigation", () => {
  it("links to the real Today and shopping sections when present", () => {
    const html = renderToStaticMarkup(createElement(AppOverviewNav, { hasToday: true, hasShopping: true }));
    expect(html).toContain('aria-label="Бърза навигация"');
    expect(html).toContain('href="#today-overview-title"');
    expect(html).toContain('href="#shopping-list"');
    expect(html).toContain('href="#menu-history"');
    expect(html).toContain('href="/app/preferences"');
  });
  it("does not link to nonexistent daily or shopping sections for new accounts", () => {
    const html = renderToStaticMarkup(createElement(AppOverviewNav, { hasToday: false, hasShopping: false }));
    expect(html).not.toContain('href="#today-overview-title"');
    expect(html).not.toContain('href="#shopping-list"');
    expect(html).toContain('href="#menu-history"');
  });
});
