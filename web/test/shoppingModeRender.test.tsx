import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ShoppingMode from "../components/ShoppingMode";
import type { ListItem } from "../lib/ingredientList";

const item = (n: number, over: Partial<ListItem>): ListItem => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, name: `Продукт ${n}`, quantity_needed: 0.5, unit: "kg",
  checked: false, category: "produce", ...over,
});

describe("shopping mode first render", () => {
  const html = renderToStaticMarkup(<ShoppingMode userId="u" menuId="m" items={[
    item(1, { name: "Ориз", category: "grains" }),
    item(2, { name: "Домати", quantity_needed: 1.21 }),
    item(3, { name: "Сирене", category: "dairy", checked: true }),
  ]} />);

  it("lists the sections in order with a tick box per ingredient", () => {
    expect(html.indexOf("Плодове и зеленчуци")).toBeLessThan(html.indexOf("Млечни продукти"));
    expect(html.indexOf("Млечни продукти")).toBeLessThan(html.indexOf("Зърнени и тестени"));
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html).toContain("1 / 3");
  });
  it("shows the amount the recipes need and how many lines are left", () => {
    expect(html).toContain("500 г");
    expect(html).toContain("1,25 кг");
    expect(html).toMatch(/Остават за купуване: <strong class="num">2<\/strong>/);
  });
  it("shows no price, saving, pack count or shop", () => {
    for (const word of ["€", "цен", "промо", "оп.", "магазин", "Kaufland"]) expect(html).not.toContain(word);
  });
});
