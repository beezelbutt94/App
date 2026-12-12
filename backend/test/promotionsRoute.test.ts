import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  storeIds: [] as unknown,
  pricesQueried: false,
  storeFilter: [] as unknown[],
}));

// A PostgREST-like builder: every filter returns the builder, awaiting it resolves the table's rows.
function table(name: string) {
  const builder: Record<string, unknown> = {};
  const chain = (method: string) => (...args: unknown[]) => {
    if (name === "prices" && method === "in" && args[0] === "store_id") state.storeFilter = args[1] as unknown[];
    return builder;
  };
  for (const m of ["select", "eq", "in", "lte", "gte", "not", "order", "limit"]) builder[m] = chain(m);
  builder.maybeSingle = async () => ({ data: { preferred_store_ids: state.storeIds }, error: null });
  builder.then = (resolve: (value: unknown) => unknown) => {
    state.pricesQueried = true;
    return Promise.resolve({ data: [], error: null }).then(resolve);
  };
  return builder;
}

vi.mock("../src/supabase.js", () => ({
  db: () => ({ from: table }),
  must: <T>(r: { data: T; error: unknown }) => {
    if (r.error) throw r.error;
    return r.data;
  },
  requireUser: async () => ({ id: "00000000-0000-4000-8000-000000000001" }),
}));

import { POST } from "../api/products/promotions.js";

const call = () => POST(new Request("https://api.example.test/api/products/promotions", { method: "POST" }));

describe("POST /api/products/promotions store validation", () => {
  beforeEach(() => {
    state.pricesQueried = false;
    state.storeFilter = [];
  });

  it("accepts the uuids Postgres generates for stores and queries their offers", async () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    state.storeIds = ids;
    const response = await call();
    expect(response.status).toBe(200);
    expect(state.pricesQueried).toBe(true);
    expect(state.storeFilter).toEqual(ids);
  });

  it("accepts any canonical uuid, not only version 1-8", async () => {
    state.storeIds = ["00000000-0000-0000-0000-000000000000"];
    expect((await call()).status).toBe(200);
  });

  it("rejects malformed or too many stores without querying prices", async () => {
    for (const bad of [["not-a-uuid"], [randomUUID(), randomUUID(), randomUUID(), randomUUID()], "x", [42]]) {
      state.storeIds = bad;
      const response = await call();
      expect(response.status).toBe(409);
      expect(state.pricesQueried).toBe(false);
    }
  });

  it("returns an empty snapshot when no store is selected", async () => {
    state.storeIds = [];
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ items: [] });
    expect(state.pricesQueried).toBe(false);
  });
});
