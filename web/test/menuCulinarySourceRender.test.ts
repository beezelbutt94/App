import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import MenuDetails from "../app/(bg)/app/menus/[id]/page";

const { sessionClient } = vi.hoisted(() => ({ sessionClient: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sessionClient }));
vi.mock("@/components/AppShell", () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/WeekAtGlance", () => ({ default: () => null }));
vi.mock("@/components/PrintMenuButton", () => ({ default: () => null }));
vi.mock("@/components/OfflineSnapshotWriter", () => ({ default: () => null }));
vi.mock("@/components/GroceryReviewList", () => ({ default: () => null }));
vi.mock("@/components/MealSwap", () => ({ default: () => null }));
vi.mock("../app/(bg)/app/recipes/actions", () => ({ pinMealToBook: () => undefined }));

describe("expanded meal details", () => {
  it("renders a source in the authored card body and shows an accessible duration once", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const sourceId = "lib-bg-main-patatnik";
    const recipes = [
      { id: sourceId + "-lunch", name: "Пататник", culinary_source_id: sourceId, prep_minutes: 25, steps: ["Сервирайте."],
        ingredients: [{ ingredient_id: "potatoes", name: "Картофи", quantity_per_portion: 100, quantity_household: 500, unit: "g" }] },
      { id: "book-user-s1", name: "Домашна рецепта", culinary_source_id: sourceId, culinary_reference: "https://example.org/recipe" },
      { id: "legacy", name: "Стара рецепта" },
    ];
    const menu = { id, user_id: "owner", status: "ready", days: 1, start_date: "2026-12-02", safety_check_passed: true,
      plan: { recipes, days: [{ day: 0, meals: recipes.map(r => ({ meal_type: "lunch", recipe_id: r.id })) }] } };
    sessionClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "household-reader" } }, error: null }) },
      from: (table: string) => {
        if (table === "menus") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: menu }) }) }) };
        if (table === "grocery_items") return { select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }) };
        throw new Error("Unexpected table " + table);
      },
    });
    const html = renderToStaticMarkup(await MenuDetails({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
    const cards = html.split('<details class="recipe-meal"').slice(1);
    expect(cards).toHaveLength(3);
    const boundary = cards[0]!.indexOf("</summary>");
    const summary = cards[0]!.slice(0, boundary);
    const body = cards[0]!.slice(boundary);
    expect(summary).toContain('dateTime="PT25M"');
    expect(summary).toContain('aria-label="Приготвяне за 25 минути"');
    expect(summary).not.toContain("Кулинарен източник");
    expect(body).toContain('href="https://www.bonapeti.bg/recepti/patatnik2/"');
    expect(body).toContain("Кулинарен източник");
    expect(body).not.toContain("25 мин");
    expect(body).toContain("Хранителна стойност · 1 порция");
    expect(body).toContain("ANSES · Ciqual 2025");
    expect(body).toContain("Витамин C");
    expect(cards[2]).toContain("Няма достатъчно данни");
    expect(cards.slice(1).join("")).not.toContain("Кулинарен източник");
    expect(html).toContain("2 декември 2026 г.");
    expect(html).not.toContain("https://example.org/recipe");
  });
});
