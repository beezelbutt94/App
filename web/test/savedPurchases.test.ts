import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GroceryReviewList from "../components/GroceryReviewList";
import ShoppingMode from "../components/ShoppingMode";
import { filterGroceryItems } from "../lib/groceryReview";
import { reconciledCost, priceTotals } from "../lib/groceryPriceCoverage";
import { needsPurchaseReview, purchaseWarning, screenPurchases } from "../lib/savedPurchases";
import { verifiedSaving } from "../lib/shoppingSync";

const bad = {
  id: "item", ingredient_id: "carrots", product_id: "77bf9ea9-12d1-4f2b-ad73-affc4bddfad1",
  display_name: "ПЮРЕ БЕБЕЛАН ЯБЪЛКИ КАЙСИИ МОРКОВИ И ВИТ С 4М 190ГР", price_source: "kzp_open_data",
  cost_eur: 33, regular_cost_eur: 43, is_promo: true, quantity_needed: 4, unit: "kg", packs: 20,
  checked: true,
};
const good = { ...bad, id: "other", display_name: "Моркови · 400 г", cost_eur: 2, checked: false };

describe("saved purchase screening", () => {
  it("retains the original line and user checkmark, removing the mismatch from all sums", () => {
    const items = screenPurchases([bad, good]);
    expect(items[0]).toMatchObject({ identity_screen: "review", id: bad.id, checked: true, display_name: bad.display_name });
    expect(items[1]).toMatchObject({ identity_screen: "v1", cost_eur: 2 });
    expect(verifiedSaving(items[0]!)).toEqual(0);
    expect(priceTotals(items)).toEqual({ recorded: 200, estimated: 0, unknown: 1 });
    expect(reconciledCost(items, 35)).toBeNull();
    expect(reconciledCost(items, 2)).toBeNull();
    expect(bad.cost_eur).toBe(33);
    expect(filterGroceryItems(items, { query: "", reviewOnly: true, remainingOnly: true })).toEqual([items[0]]);
  });
  it("handles named baseline estimates, missing IDs and shortened known labels", () => {
    const base = { product_id: null, price_source: "baseline" };
    expect(needsPurchaseReview({ ...bad, ...base })).toBe(true);
    expect(needsPurchaseReview({ ...good, ...base })).toBe(false);
    expect(needsPurchaseReview({ ...base, ingredient_id: "dry_beans", display_name: "Зрял боб (ориентировъчна цена)" })).toBe(false);
    expect(needsPurchaseReview({ ...good, product_id: "791147a0-a031-429a-a9a5-ccb3ac252093" })).toBe(true);
    expect(needsPurchaseReview({ ...good, product_id: null })).toBe(true);
    expect(needsPurchaseReview({ ...good, ingredient_id: null })).toBe(true);
  });
  it("warns on desktop, mobile, shopping and print without offering a price or a tick", () => {
    const items = screenPurchases([bad]);
    const html = renderToStaticMarkup(createElement(GroceryReviewList, { items, title: "Покупки" }));
    expect(html.split(purchaseWarning)).toHaveLength(4);
    expect(html.split('class="grocery-print-only"')[1]).toContain(bad.display_name);
    expect(html).not.toContain("33,00");
    const mode = renderToStaticMarkup(createElement(ShoppingMode, { userId: "u", menuId: "m", items, stores: {} }));
    expect(mode).toContain(purchaseWarning);
    expect(mode).not.toContain('type="checkbox"');
    expect(mode).not.toContain("Всичко е в кошницата");
  });
});
