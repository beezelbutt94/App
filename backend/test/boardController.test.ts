import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalog, catalogOffers } from "./catalog.js";
import { prefs } from "./fixtures.js";
import { validatePlanSafety } from "../src/domain/safety.js";
import type { PlanDraft } from "../src/domain/types.js";

const { rpc } = vi.hoisted(() => ({rpc: vi.fn()}));
vi.mock("../src/supabase.js", () => ({db: () => ({rpc}), must: (r: {data: unknown; error: unknown}) => {
  if (r.error) throw new Error("database unavailable"); return r.data;
}}));
beforeEach(() => {
  vi.resetModules(); rpc.mockReset();
  for (const [k, v] of Object.entries({ SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "x".repeat(40), CRON_SECRET: "c".repeat(20),
    PUBLIC_BASE_URL: "https://api.koshiyam.app", PLANNER: "library" })) vi.stubEnv(k, v);
  rpc.mockImplementation(async (_fn, {p_lines, p_budget_eur}) => {
    const total = p_lines.reduce((n: number, l: {packs: number; price_eur: number}) => n + Math.round(l.packs * l.price_eur * 100) / 100, 0);
    return {data: {currency: "EUR", reference_currency: "BGN", conversion_rate: 1.95583,
      total_eur: Math.round(total * 100) / 100, reference_total_bgn: Math.round(total * 1.95583 * 100) / 100,
      budget_eur: p_budget_eur, within_budget: total <= p_budget_eur}, error: null};
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

const input = () => ({ prefs: prefs({budgetEur: 300, adults: 2, children: 2, childrenAges: [5, 1]}),
  startDate: "2026-11-03", stores: [{id: "store-1", chain: "lidl", name: "Selected store", city: "Varna"}],
  ingredients: catalog(), offers: {byIngredient: catalogOffers(), staleChains: []} });

describe("sequential production board controller", () => {
  it("returns a full family week only after the numeric audit and short-life routing", async () => {
    const {runBoardPlan} = await import("../src/board/controller.js");
    const result = await runBoardPlan(input(), new Map(), {menuId: "board-test"});
    expect(result.plan.days).toHaveLength(7);
    expect(result.plan.days.flatMap((d) => d.meals)).toHaveLength(21);
    expect(result.financeAudit?.total_eur).toBe(result.grocery.total);
    expect(rpc.mock.calls[0]![0]).toBe("board_audit_basket");
    // High-risk food is cooked within a day of shopping, or (meat and fish) frozen on shopping day for later.
    for (const line of result.grocery.lines.filter((l) => l.risk === "high")) {
      const fresh = line.freezeBy ?? line.cookBy!;
      expect(Date.parse(fresh) - Date.parse(line.shopOn)).toBeLessThanOrEqual(86400_000);
    }
    expect(JSON.stringify(result)).not.toContain("admin_ai_cost");
    expect(JSON.stringify(result)).not.toContain("board_content_drafts");
  });
  it("fails closed if SQL disagrees with the cart or the selected stores cannot be resolved", async () => {
    const {runBoardPlan, auditBasket} = await import("../src/board/controller.js");
    const result = await runBoardPlan(input(), new Map(), {menuId: "audit-test"});
    rpc.mockResolvedValue({data: {currency: "EUR", total_eur: 0, within_budget: true}, error: null});
    await expect(auditBasket(result, 300)).rejects.toThrow("Finance audit rejected");
    await expect(runBoardPlan({...input(), stores: []}, new Map())).rejects.toThrow("stores could not be resolved");
  });
  it("rejects negative, nonfinite and excessive recipe quantities even at a model boundary", () => {
    const c = catalog(), p = prefs();
    for (const q of [-1, 0, Infinity, 100000]) {
      const plan: PlanDraft = { recipes: [{id: "bad", name: "Rice", mealType: "dinner", ingredients: [
        {ingredientId: "rice", quantityPerPortion: q, unit: "g"}], steps: [], prepMinutes: 1,
        difficulty: "novice", cuisine: "international", kcalPerPortion: 100}], days: [], notes: []};
      expect(validatePlanSafety(plan, c, new Set(c.keys()), p).some((v) => v.kind === "quantity")).toBe(true);
    }
  });
});
