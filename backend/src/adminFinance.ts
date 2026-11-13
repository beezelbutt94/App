/**
 * The project's money, as the founder dashboard shows it. Pure arithmetic on integer euro cents: nothing here reads
 * Stripe or guesses a tax position. Tax rates are whatever the founder entered with an accountant; while a rate is
 * unset, the figures that depend on it are null rather than assumed.
 */
export type EntryKind = "expense" | "income" | "refund";

export interface LedgerRow {
  kind: EntryKind;
  category: string;
  vendor: string;
  eur_cents: number;
  occurred_on: string; // YYYY-MM-DD
}

export interface TaxSettings {
  vat_rate_pct: number | null;
  income_tax_rate_pct: number | null;
}

export interface FinanceSummary {
  /** What customers paid, before anything is taken off. */
  income_cents: number;
  refunds_cents: number;
  /** Income minus refunds. */
  net_income_cents: number;
  /** VAT contained in the net income (prices include VAT); null while no VAT rate is set. */
  vat_cents: number | null;
  /** Net income without VAT (equal to net income while no VAT rate is set). */
  income_after_vat_cents: number;
  expenses_cents: number;
  expenses_by_category: { name: string; cents: number }[];
  expenses_by_vendor: { name: string; cents: number }[];
  /** Income after expenses: income without VAT minus all expenses. Negative while the project costs more than it earns. */
  profit_before_tax_cents: number;
  /** Tax on a positive profit; null while no income tax rate is set. */
  income_tax_cents: number | null;
  /** Income after tax: net income minus VAT and income tax; null while both rates are unset. */
  income_after_tax_cents: number | null;
  /** What is left after expenses and tax; null while the income tax rate is unset. */
  net_profit_cents: number | null;
  entries: number;
}

const validRate = (rate: number | null): rate is number => rate !== null && Number.isFinite(rate) && rate >= 0 && rate <= 100;

function grouped(rows: LedgerRow[], key: (row: LedgerRow) => string): { name: string; cents: number }[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(key(row), (totals.get(key(row)) ?? 0) + row.eur_cents);
  return [...totals].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
}

/** Rows whose date falls in [from, to], both inclusive; either bound may be left open. */
export function inRange(rows: LedgerRow[], from?: string | null, to?: string | null): LedgerRow[] {
  return rows.filter((row) => (!from || row.occurred_on >= from) && (!to || row.occurred_on <= to));
}

export function financeSummary(rows: LedgerRow[], tax: TaxSettings): FinanceSummary {
  const sum = (kind: EntryKind) => rows.filter((r) => r.kind === kind).reduce((total, r) => total + r.eur_cents, 0);
  const income = sum("income"), refunds = sum("refund"), expenses = sum("expense");
  const net = income - refunds;
  // Consumer prices include VAT, so the VAT inside a gross amount is gross * rate / (100 + rate).
  const vat = validRate(tax.vat_rate_pct) ? Math.round((Math.max(0, net) * tax.vat_rate_pct) / (100 + tax.vat_rate_pct)) : null;
  const afterVat = net - (vat ?? 0);
  const profit = afterVat - expenses;
  const incomeTax = validRate(tax.income_tax_rate_pct) ? Math.round((Math.max(0, profit) * tax.income_tax_rate_pct) / 100) : null;
  const spending = rows.filter((r) => r.kind === "expense");
  return {
    income_cents: income, refunds_cents: refunds, net_income_cents: net, vat_cents: vat, income_after_vat_cents: afterVat,
    expenses_cents: expenses, expenses_by_category: grouped(spending, (r) => r.category), expenses_by_vendor: grouped(spending, (r) => r.vendor),
    profit_before_tax_cents: profit, income_tax_cents: incomeTax,
    income_after_tax_cents: vat === null && incomeTax === null ? null : net - (vat ?? 0) - (incomeTax ?? 0),
    net_profit_cents: incomeTax === null ? null : profit - incomeTax,
    entries: rows.length,
  };
}

/** An amount typed by a person (two decimals at most) as integer cents, or null when it is not a valid amount. */
export function toCents(amount: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return null;
  const cents = Math.round(amount * 100);
  return Math.abs(amount * 100 - cents) < 1e-6 && cents > 0 ? cents : null;
}

/** The euro value of an entry: itself for EUR, converted at the rate given when it was entered for USD. */
export function toEurCents(amountCents: number, currency: "EUR" | "USD", usdToEur: number | null | undefined): number | null {
  if (currency === "EUR") return amountCents;
  if (typeof usdToEur !== "number" || !Number.isFinite(usdToEur) || usdToEur < 0.1 || usdToEur > 10) return null;
  const cents = Math.round(amountCents * usdToEur);
  return cents > 0 ? cents : null;
}
