import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureCatalog, ensurePortal } from "../src/billing/setup.js";
import { PLANS } from "../src/billing/plans.js";

type Price = { id: string; unit_amount: number; currency: string; recurring: { interval: string; interval_count: number }; product: string };
let prices: Map<string, Price>; // lookup key -> active price
let portal: { id: string; features: { subscription_update: { enabled: boolean; products?: { product: string; prices: string[] }[] } } } | null;
const created = vi.fn();
const deactivated = vi.fn();
const portalUpdates = vi.fn();

const fake = {
  prices: {
    list: async ({ lookup_keys }: { lookup_keys: string[] }) => ({ data: prices.has(lookup_keys[0]!) ? [prices.get(lookup_keys[0]!)!] : [] }),
    create: async (params: { lookup_key: string; unit_amount: number; recurring: { interval: string } }) => {
      created(params);
      const price = { id: `price_new_${params.lookup_key}`, unit_amount: params.unit_amount, currency: "eur",
        recurring: { interval: params.recurring.interval, interval_count: 1 }, product: "prod_1" };
      prices.set(params.lookup_key, price);
      return price;
    },
    update: async (id: string, params: unknown) => { deactivated(id, params); return {}; },
  },
  products: { search: async () => ({ data: [{ id: "prod_1" }] }), create: vi.fn() },
  billingPortal: {
    configurations: {
      list: async () => ({ data: portal ? [portal] : [] }),
      update: async (id: string, params: unknown) => { portalUpdates(id, params); return {}; },
      create: vi.fn(),
    },
  },
} as unknown as Stripe;

const priceFor = (key: keyof typeof PLANS, amount: number = PLANS[key].amountCents): Price => ({
  id: `price_${key}_${amount}`, unit_amount: amount, currency: "eur",
  recurring: { interval: PLANS[key].interval, interval_count: 1 }, product: "prod_1",
});

beforeEach(() => {
  prices = new Map((Object.keys(PLANS) as (keyof typeof PLANS)[]).map((k) => [PLANS[k].lookupKey, priceFor(k)]));
  portal = null;
  created.mockClear(); deactivated.mockClear(); portalUpdates.mockClear();
});

describe("the Stripe catalog follows the advertised prices", () => {
  it("changes nothing when every price matches the plans", async () => {
    await ensureCatalog(fake);
    expect(created).not.toHaveBeenCalled();
    expect(deactivated).not.toHaveBeenCalled();
  });

  it("replaces a price whose amount no longer matches, moving the lookup key and retiring the old price", async () => {
    prices.set(PLANS.monthly.lookupKey, priceFor("monthly", 2500)); // Stripe still charges the old amount
    await ensureCatalog(fake);
    expect(created).toHaveBeenCalledTimes(1);
    expect(created.mock.calls[0]![0]).toMatchObject({
      lookup_key: PLANS.monthly.lookupKey, unit_amount: PLANS.monthly.amountCents, transfer_lookup_key: true,
    });
    expect(deactivated).toHaveBeenCalledWith("price_monthly_2500", { active: false });
  });

  it("gives a changed-back price a new idempotency key, so Stripe does not answer with the retired price", async () => {
    // Stripe as it behaves: a repeated idempotency key returns the first response and does nothing.
    const byKey = new Map<string, Price>();
    const active = new Map(prices);
    const retired: string[] = [];
    let n = 0;
    const replaying = {
      ...fake,
      prices: {
        list: async ({ lookup_keys }: { lookup_keys: string[] }) => ({ data: active.has(lookup_keys[0]!) ? [active.get(lookup_keys[0]!)!] : [] }),
        create: async (params: { lookup_key: string; unit_amount: number; recurring: { interval: string } }, options: { idempotencyKey: string }) => {
          const stored = byKey.get(options.idempotencyKey);
          if (stored) return stored;
          const price = { id: `price_${++n}`, unit_amount: params.unit_amount, currency: "eur",
            recurring: { interval: params.recurring.interval, interval_count: 1 }, product: "prod_1" };
          byKey.set(options.idempotencyKey, price);
          active.set(params.lookup_key, price);
          return price;
        },
        update: async (id: string) => {
          retired.push(id);
          for (const [key, price] of active) if (price.id === id) active.delete(key);
          return {};
        },
      },
    } as unknown as Stripe;
    const key = PLANS.monthly.lookupKey;
    const plans = PLANS as unknown as Record<string, { amountCents: number }>;
    const advertised = PLANS.monthly.amountCents;
    try {
      active.delete(key);
      await ensureCatalog(replaying); // first price at the advertised amount
      const first = active.get(key)!.id;
      plans.monthly!.amountCents = advertised + 500;
      await ensureCatalog(replaying); // the price goes up
      const raised = active.get(key)!.id;
      plans.monthly!.amountCents = advertised;
      await ensureCatalog(replaying); // and back, inside Stripe's idempotency window
      const current = active.get(key);
      expect(current).toMatchObject({ unit_amount: advertised });
      expect([first, raised]).not.toContain(current!.id);
      expect(retired).toEqual([first, raised]);
    } finally {
      plans.monthly!.amountCents = advertised;
    }
  });

  it("retires nothing when Stripe shows no active successor for the lookup key", async () => {
    prices.set(PLANS.monthly.lookupKey, priceFor("monthly", 2500));
    const stale = {
      ...fake,
      prices: { ...fake.prices, create: async () => priceFor("monthly") }, // answers, but the lookup key never moves
    } as unknown as Stripe;
    await expect(ensureCatalog(stale)).rejects.toThrow(/nothing was retired/);
    expect(deactivated).not.toHaveBeenCalled();
  });

  it("creates a missing price", async () => {
    prices.delete(PLANS.weekly.lookupKey);
    await ensureCatalog(fake);
    expect(created.mock.calls.map((c) => c[0].lookup_key)).toEqual([PLANS.weekly.lookupKey]);
    expect(deactivated).not.toHaveBeenCalled();
  });

  it("points an existing portal's plan switcher at the current prices", async () => {
    portal = { id: "bpc_1", features: { subscription_update: { enabled: true, products: [{ product: "prod_1", prices: ["price_old"] }] } } };
    await ensurePortal(fake);
    expect(portalUpdates).toHaveBeenCalledTimes(1);
    const params = portalUpdates.mock.calls[0]![1] as { features: { subscription_update: { products: { prices: string[] }[] } } };
    expect(params.features.subscription_update.products[0]!.prices.sort()).toEqual([...prices.values()].map((p) => p.id).sort());
    portalUpdates.mockClear();
    portal.features.subscription_update.products = [{ product: "prod_1", prices: [...prices.values()].map((p) => p.id) }];
    await ensurePortal(fake);
    expect(portalUpdates).not.toHaveBeenCalled();
  });
});
