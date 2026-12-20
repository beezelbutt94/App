import { adminApi } from "./dashboard";

export interface PersonRow {
  id: string; email: string | null; display_name: string | null; created_at: string; free_plans_used: number;
  is_founder: boolean; is_admin: boolean;
  blocked: { reason: string | null; blocked_at: string } | null;
  roles: { role: "tester" | "moderator"; expires_at: string | null; active: boolean }[];
  subscription: { plan: string; status: string; current_period_end: string | null } | null;
}
export interface PeoplePage { page: number; page_size: number; total: number; query: string; users: PersonRow[] }

export interface Summary {
  income_cents: number; refunds_cents: number; net_income_cents: number; vat_cents: number | null; income_after_vat_cents: number;
  expenses_cents: number; expenses_by_category: { name: string; cents: number }[]; expenses_by_vendor: { name: string; cents: number }[];
  profit_before_tax_cents: number; income_tax_cents: number | null; income_after_tax_cents: number | null; net_profit_cents: number | null; entries: number;
}
export interface FinanceEntry { id: number; kind: "expense" | "income" | "refund"; category: string; vendor: string; amount_cents: number;
  currency: string; eur_cents: number; occurred_on: string; note: string | null; source: string }
export interface FinancePage {
  from: string; to: string; truncated: boolean; entries: FinanceEntry[];
  settings: { vat_rate_pct: number | null; income_tax_rate_pct: number | null; usd_to_eur: number | null; updated_at: string | null };
  period: Summary; year_to_date: Summary; all_time: Summary;
  audit: { id: number; action: string; target_user_id: string | null; detail: Record<string, unknown>; created_at: string }[];
}

export const loadPeople = (q: string, page: number) =>
  adminApi(`/api/health?admin=users&q=${encodeURIComponent(q)}&page=${page}`) as Promise<PeoplePage>;
export const loadFinance = (from: string, to: string) =>
  adminApi(`/api/health?admin=finance&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`) as Promise<FinancePage>;
export const founderAction = (body: Record<string, unknown>) => adminApi("/api/health?admin=action", body);

/** Euro cents for the dashboard; null means "not known until the founder sets the tax rates". */
export const money = (cents: number | null) => cents === null ? "— (задай данъчните ставки)"
  : new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(cents / 100);

export const isoDate = (value: unknown): string | null =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(value).toISOString().slice(0, 10) === value ? value : null;
export const uuid = (value: unknown): string | null =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : null;
