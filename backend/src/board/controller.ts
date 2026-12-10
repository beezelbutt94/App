/**
 * TinyFish ingestion -> validated cached offers -> Logistics -> Dietologist -> Financist -> Chef
 * -> deterministic postflight/SQL audit -> existing mobile projection. Admin agents have a separate entry.
 * No user waits for a new multi-minute browser run; ingestion is asynchronous, shared public data only.
 */
import { reviewedInventory } from "../planner/labelInventory.js";
import { assertSelectedStores, shortLifeIngredients } from "./guards.js";
import { checkFeasibility, generatePlan, type PlanInputs, type PlanResult } from "../planner/generate.js";
import { db, must } from "../supabase.js";
import { effectivePrice } from "../domain/types.js";

export interface FinanceAudit {
  total_eur: number;
  reference_total_bgn: number;
  budget_eur: number;
  within_budget: boolean;
  currency: "EUR";
  reference_currency: "BGN";
  conversion_rate: number;
}

/** Do not accept a model/client total. Audit real pack counts and unit prices from the server-built cart. */
export async function auditBasket(result: Pick<PlanResult, "grocery">, budgetEur: number): Promise<FinanceAudit> {
  const audit = must(await db().rpc("board_audit_basket", {
    p_lines: result.grocery.lines.map((l) => ({ packs: l.packs, price_eur: effectivePrice(l.offer) })),
    p_budget_eur: budgetEur,
  }), "numeric basket audit") as FinanceAudit;
  if (!audit || audit.currency !== "EUR" || !audit.within_budget ||
    !Number.isFinite(Number(audit.total_eur)) || Math.abs(Number(audit.total_eur) - result.grocery.total) > 0.011)
    throw new Error("Finance audit rejected the generated basket");
  return audit;
}

export async function runBoardPlan(inputs: PlanInputs, allergenNames: Map<string, string>,
  owner: { userId?: string; menuId?: string } = {}): Promise<PlanResult> {
  // Logistics: no guessed place-id/GPS matching, no profile sent to TinyFish, no new store introduced.
  assertSelectedStores(inputs.prefs.storeIds, inputs.stores);
  const routed = reviewedInventory({ ...inputs, ingredients: shortLifeIngredients(inputs.ingredients) });
  // Dietologist hard exclusions are performed inside feasibility and again on every final recipe.
  // Financist first proves budget feasibility; Chef cannot use an LLM-proposed minimum/total.
  checkFeasibility(routed);
  const result = await generatePlan(routed, allergenNames, owner);
  // Finance runs a second time after the Chef: a preliminary affordable list cannot approve a changed cart.
  result.financeAudit = await auditBasket(result, inputs.prefs.budgetEur);
  result.plan.notes.push(inputs.prefs.locale === "bg"
    ? "Краткотрайните продукти са планирани за първите 48 часа след пазаруване. Проверете срока на опаковката."
    : "Short-life ingredients are scheduled within the first 48 hours after shopping. Check the package use-by date.");
  // Store no raw admin analysis in PlanResult or menus.plan.
  return result;
}
