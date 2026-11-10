import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { BlogFeed } from "../components/BlogFeed";

describe("Blog tab navigation without client hydration", () => {
  it("uses real href destinations so maintenance can be selected without JavaScript", () => {
    const page = renderToStaticMarkup(createElement(BlogFeed, { updates: [], initialTab: "changes" }));
    expect(page).toContain('href="/blog?section=maintenance"');
    expect(page).toContain('href="/blog"');
    expect(page).toContain('aria-selected="true"');
  });
  it("renders maintenance selected on a direct query-string visit", () => {
    const page = renderToStaticMarkup(createElement(BlogFeed, { updates: [], initialTab: "maintenance" }));
    expect(page).toContain('aria-selected="true"');
    expect(page).toContain('Търси съобщения за поддръжка');
  });
});
