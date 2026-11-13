import { describe, expect, it } from "vitest";
import { financeSummary, inRange, toCents, toEurCents, type LedgerRow } from "../src/adminFinance.js";

const row = (kind: LedgerRow["kind"], eur_cents: number, category = "hosting", vendor = "Vercel", occurred_on = "2026-11-05"): LedgerRow =>
  ({ kind, eur_cents, category, vendor, occurred_on });

describe("project finance summary", () => {
  const rows = [row("income", 100000, "subscriptions", "Stripe"), row("income", 20000, "subscriptions", "Stripe"), row("refund", 20000, "subscriptions", "Stripe"),
    row("expense", 22080), row("expense", 4600, "data", "TinyFish"), row("expense", 920, "hosting", "Railway")];

  it("separates income, refunds and expenses and groups the expenses", () => {
    const s = financeSummary(rows, { vat_rate_pct: null, income_tax_rate_pct: null });
    expect(s).toMatchObject({ income_cents: 120000, refunds_cents: 20000, net_income_cents: 100000, expenses_cents: 27600, entries: 6 });
    expect(s.expenses_by_category).toEqual([{ name: "hosting", cents: 23000 }, { name: "data", cents: 4600 }]);
    expect(s.expenses_by_vendor).toEqual([{ name: "Vercel", cents: 22080 }, { name: "TinyFish", cents: 4600 }, { name: "Railway", cents: 920 }]);
    expect(s.expenses_by_category.reduce((n, c) => n + c.cents, 0)).toBe(s.expenses_cents);
  });

  it("shows no after-tax figures until the founder has set the rates", () => {
    const s = financeSummary(rows, { vat_rate_pct: null, income_tax_rate_pct: null });
    expect(s.vat_cents).toBeNull();
    expect(s.income_tax_cents).toBeNull();
    expect(s.income_after_tax_cents).toBeNull();
    expect(s.net_profit_cents).toBeNull();
    // Income after expenses needs no tax rate.
    expect(s.profit_before_tax_cents).toBe(72400);
  });

  it("takes VAT out of VAT-inclusive income and taxes only a positive profit", () => {
    const s = financeSummary(rows, { vat_rate_pct: 20, income_tax_rate_pct: 10 });
    expect(s.vat_cents).toBe(16667); // 1000.00 * 20 / 120
    expect(s.income_after_vat_cents).toBe(83333);
    expect(s.profit_before_tax_cents).toBe(55733);
    expect(s.income_tax_cents).toBe(5573);
    expect(s.net_profit_cents).toBe(50160);
    expect(s.income_after_tax_cents).toBe(100000 - 16667 - 5573);
    expect(s.net_profit_cents).toBe(s.income_after_tax_cents! - s.expenses_cents);
  });

  it("reports a loss as a loss with no income tax", () => {
    const s = financeSummary([row("expense", 5345)], { vat_rate_pct: 20, income_tax_rate_pct: 10 });
    expect(s).toMatchObject({ income_cents: 0, vat_cents: 0, profit_before_tax_cents: -5345, income_tax_cents: 0, net_profit_cents: -5345 });
  });

  it("treats a zero rate as set and an impossible rate as unset", () => {
    expect(financeSummary(rows, { vat_rate_pct: 0, income_tax_rate_pct: 0 })).toMatchObject({ vat_cents: 0, income_tax_cents: 0, net_profit_cents: 72400 });
    expect(financeSummary(rows, { vat_rate_pct: Number.NaN, income_tax_rate_pct: 150 })).toMatchObject({ vat_cents: null, income_tax_cents: null });
  });

  it("is empty for no rows", () => {
    expect(financeSummary([], { vat_rate_pct: 20, income_tax_rate_pct: 10 })).toMatchObject({ income_cents: 0, expenses_cents: 0, net_profit_cents: 0, entries: 0 });
  });

  it("selects a period inclusively", () => {
    const dated = [row("expense", 1, "a", "a", "2026-10-31"), row("expense", 2, "a", "a", "2026-11-01"), row("expense", 3, "a", "a", "2026-11-30"), row("expense", 4, "a", "a", "2026-12-01")];
    expect(inRange(dated, "2026-11-01", "2026-11-30").map((r) => r.eur_cents)).toEqual([2, 3]);
    expect(inRange(dated, null, "2026-11-01").map((r) => r.eur_cents)).toEqual([1, 2]);
    expect(inRange(dated).length).toBe(4);
  });
});

describe("amounts", () => {
  it("turns a typed amount into exact cents or refuses it", () => {
    expect(toCents(24)).toBe(2400);
    expect(toCents(5.45)).toBe(545);
    expect(toCents(0.29)).toBe(29);
    expect(toCents(19.99)).toBe(1999);
    for (const bad of [0, -1, 10.005, 0.001, Number.NaN, Infinity, 1_000_001]) expect(toCents(bad), String(bad)).toBeNull();
  });

  it("values a USD entry in euro at the rate entered with it", () => {
    expect(toEurCents(2400, "EUR", null)).toBe(2400);
    expect(toEurCents(2400, "USD", 0.92)).toBe(2208);
    expect(toEurCents(2400, "USD", null)).toBeNull();
    expect(toEurCents(2400, "USD", 0)).toBeNull();
    expect(toEurCents(2400, "USD", 50)).toBeNull();
  });
});
