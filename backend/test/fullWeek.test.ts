import { afterEach, expect, it, vi } from "vitest";
import { addDays } from "../src/domain/grocery.js";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("generates all seven days including Saturday and Sunday and rejects a truncated week before saving", async () => {
  for (const [key, value] of Object.entries({
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40),
    PUBLIC_BASE_URL: "https://api.example.com", CRON_SECRET: "c".repeat(20), PLANNER: "library",
  })) vi.stubEnv(key, value);
  const { generatePlan, savePlan } = await import("../src/planner/generate.js");
  const input = { prefs: prefs({ days: 7, adults: 2, children: 2, childrenAges: [5, 1] }),
    startDate: "2026-11-02", ingredients: catalog() };
  const result = await generatePlan(input, new Map(), { menuId: "full-week" });
  expect(result.plan.days.map((d) => d.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  // Written by the recipe library, with nothing bought too late to cook and the reminder about food that does not keep.
  expect(result.source).toBe("library");
  expect(result.list.late).toEqual([]);
  expect(result.list.lines.length).toBeGreaterThan(15);
  expect(result.plan.notes).toContain("Краткотрайните продукти са планирани за първите 48 часа след пазаруване. Проверете срока на опаковката.");
  expect(result.plan.days.flatMap((d) => d.meals)).toHaveLength(21);
  expect(result.plan.days.map((d) => addDays(input.startDate, d.day))).toEqual([
    "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08",
  ]);
  // A five-day working week must never be persisted as a completed seven-day request.
  await expect(savePlan("menu", "user", input, { ...result,
    plan: { ...result.plan, days: result.plan.days.slice(0, 5) },
  })).rejects.toThrow("Cannot save an incomplete menu");
  // Seven entries with a duplicate Friday are not a full week either.
  await expect(savePlan("menu", "user", input, { ...result,
    plan: { ...result.plan, days: [...result.plan.days.slice(0, 6), result.plan.days[4]!] },
  })).rejects.toThrow("Cannot save an incomplete menu");
});
