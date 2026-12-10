import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GroceryReviewList from "../components/GroceryReviewList";

describe("Grocery explorer markup", () => {
  const items = [
    { id: "a", display_name: "Яйца", quantity_needed: 100, unit: "бр", packs: 8, cost_eur: 18, price_source: "baseline", checked: false },
    { id: "b", display_name: "Картофи", quantity_needed: 2, unit: "кг", packs: 1, cost_eur: 3, price_source: "scraper", checked: true },
  ];
  it("shows search, filters, progress and flagged quantities accessibly", () => {
    const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
    expect(html).toContain('type="search"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Напредък на покупките"');
    expect(html).toContain("48 или повече броя");
    expect(html).toContain("1 / 2");
  });
  it("distinguishes estimated baseline prices from recorded catalog prices in screen and print views", () => {
    const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
    expect(html).toContain("Ориентировъчна оценка");
    expect(html).toContain("Записана каталожна цена");
    expect(html).toContain("За 1 продукт");
    // Only the distinctly labelled estimate subtotal may contain this amount.
    expect(html).toContain("по оценки 18,00");
    expect(html.replace("по оценки 18,00", "")).not.toContain("18,00");
    expect(html).toContain("3,00");
    const print = html.split('class="grocery-print-only"')[1] ?? "";
    expect(print).toContain("Ориентировъчна оценка");
  });
  it("always includes an independent full print table", () => {
    const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
    const print = html.split('class="grocery-print-only"')[1] ?? "";
    expect(print).toContain("пълен списък");
    expect(print).toContain("Яйца");
    expect(print).toContain("Картофи");
  });
});
