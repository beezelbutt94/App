import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GroceryReviewList from "../components/GroceryReviewList";

describe("List explorer markup", () => {
  const items = [
    { id: "a", name: "Яйца", quantity_needed: 100, unit: "pc", checked: false, category: "eggs" },
    { id: "b", name: "Картофи", quantity_needed: 1.21, unit: "kg", checked: true, category: "produce" },
  ];
  const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
  it("shows search, filters, progress and flagged quantities accessibly", () => {
    expect(html).toContain('type="search"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Напредък на покупките"');
    expect(html).toContain("48 или повече броя");
    expect(html).toContain("1 / 2");
  });
  it("shows each ingredient with the amount the recipes need, and nothing about prices, packs or shops", () => {
    expect(html).toContain("100 бр.");
    expect(html).toContain("1,25 кг");
    for (const word of ["Цена", "цена", "Опаковки", "оп.", "€", "EUR", "Източник", "каталожна", "магазин", "промо"]) expect(html).not.toContain(word);
  });
  it("always includes an independent full print table", () => {
    const print = html.split('class="grocery-print-only"')[1] ?? "";
    expect(print).toContain("пълен списък");
    expect(print).toContain("Яйца");
    expect(print).toContain("Картофи");
    expect(print).toContain("1,25 кг");
  });
});
