import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  invoices: [] as { id: string; status: string; amount_paid: number; status_transitions: { paid_at: number } }[],
  update: vi.fn(async () => ({})),
  listError: null as Error | null,
}));
vi.mock("../src/billing/stripe.js", () => ({
  REFUND_WINDOW_MS: 48 * 3600 * 1000,
  stripe: () => ({
    subscriptions: { update: state.update },
    invoices: {
      list: async () => { if (state.listError) throw state.listError; return { data: state.invoices }; },
      retrieve: async (id: string) => state.invoices.find((i) => i.id === id) ?? { id, status: "open", amount_paid: 0 },
    },
  }),
}));
vi.mock("../src/supabase.js", () => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order", "limit"]) q[m] = () => q;
  q.maybeSingle = async () => ({ data: state.row, error: null });
  return {
    requireUser: async () => ({ id: "user-1" }),
    db: () => ({ from: () => q }),
    must: (r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data; },
  };
});
import { POST } from "../api/billing/cancel.js";

const now = Math.floor(Date.now() / 1000);
const cancel = () => POST(new Request("https://api.example.test/api/billing/cancel", { method: "POST" }));
const row = (over: Record<string, unknown> = {}) => ({
  stripe_subscription_id: "sub_1", plan: "yearly", status: "active", initial_invoice_id: "in_1",
  initial_paid_at: new Date((now - 3600) * 1000).toISOString(), refunded_at: null,
  current_period_end: new Date((now + 30 * 86400) * 1000).toISOString(), trial_end: null, ...over,
});

beforeEach(() => {
  state.update.mockClear();
  state.listError = null;
  state.row = row();
  state.invoices = [];
});

describe("the refund quoted on cancellation", () => {
  it("quotes what was actually paid, including a plan change, not the current plan's list price", async () => {
    state.invoices = [
      { id: "in_1", status: "paid", amount_paid: 800, status_transitions: { paid_at: now - 3600 } },
      { id: "in_upgrade", status: "paid", amount_paid: 19200, status_transitions: { paid_at: now - 1800 } },
    ];
    const response = await cancel();
    expect(await response.json()).toEqual({ outcome: "refund_pending", amount_eur: 200 });
    expect(state.update).toHaveBeenCalledWith("sub_1", { cancel_at_period_end: true });
  });

  it("quotes a discounted first payment at the discounted amount", async () => {
    state.row = row({ plan: "monthly" });
    state.invoices = [{ id: "in_1", status: "paid", amount_paid: 1000, status_transitions: { paid_at: now - 3600 } }];
    expect(await (await cancel()).json()).toEqual({ outcome: "refund_pending", amount_eur: 10 });
  });

  it("changes nothing when Stripe cannot report the payments", async () => {
    state.listError = new Error("stripe unavailable");
    expect((await cancel()).status).toBe(500);
    expect(state.update).not.toHaveBeenCalled();
  });

  it("does not read invoices outside the 48 h window", async () => {
    state.row = row({ initial_paid_at: new Date((now - 50 * 3600) * 1000).toISOString() });
    state.listError = new Error("must not be called");
    const body = await (await cancel()).json();
    expect(body.outcome).toBe("cancel_at_period_end");
  });
});
