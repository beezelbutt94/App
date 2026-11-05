import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GroceryReviewList from "../components/GroceryReviewList";

describe("Grocery explorer markup", () => {
  const items = [
    { id: "a", display_name: "Яйца", quantity_needed: 100, unit: "бр", packs: 8, cost_eur: 18, checked: false },
    { id: "b", display_name: "Картофи", quantity_needed: 2, unit: "кг", packs: 1, cost_eur: 3, checked: true },
  ];
  it("shows search, filters, progress and flagged quantities accessibly", () => {
    const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
    expect(html).toContain('type="search"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Напредък на покупките"');
    expect(html).toContain("48 или повече броя");
    expect(html).toContain("1 / 2");
  });
  it("always includes an independent full print table", () => {
    const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
    const print = html.split('class="grocery-print-only"')[1] ?? "";
    expect(print).toContain("пълен списък");
    expect(print).toContain("Яйца");
    expect(print).toContain("Картофи");
  });
});
