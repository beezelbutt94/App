import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ShoppingMode from "../components/ShoppingMode";
import type { ShoppingItem } from "../lib/shoppingSync";

const item = (n: number, over: Partial<ShoppingItem>): ShoppingItem => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, display_name: `Продукт ${n}`, quantity_needed: 0.5, unit: "kg",
  packs: 1, cost_eur: 2, price_source: "kzp_open_data", checked: false, category: "produce", ...over,
});

describe("shopping mode first render", () => {
  const html = renderToStaticMarkup(<ShoppingMode userId="u" menuId="m" stores={{ s1: "Kaufland Младост" }} items={[
    item(1, { display_name: "Ориз", category: "grains" }),
    item(2, { display_name: "Домати", store_id: "s1", is_promo: true, regular_cost_eur: 3, cost_eur: 2 }),
    item(3, { display_name: "Сирене", category: "dairy", checked: true, price_source: "baseline", cost_eur: 7.77 }),
  ]} />);

  it("lists aisles in walk order with a tick box per product", () => {
    expect(html.indexOf("Плодове и зеленчуци")).toBeLessThan(html.indexOf("Млечни продукти"));
    expect(html.indexOf("Млечни продукти")).toBeLessThan(html.indexOf("Зърнени и тестени"));
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html).toContain("1 / 3");
  });
  it("names the shop and the saving for a recorded promotion", () => {
    expect(html).toContain("Kaufland Младост");
    expect(html).toMatch(/промо −1,00\s€/);
  });
  it("never prints an estimated price as a shop price", () => {
    expect(html).not.toContain("7,77");
    expect(html).toContain("Остава по записани цени");
  });
});
