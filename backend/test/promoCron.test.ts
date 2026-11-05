import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  updateEq: vi.fn(),
  sources: [] as Array<{
    source_id: string;
    chain_code: string;
    source_url: string;
    etag: string | null;
    last_modified: string | null;
    last_enqueued_at: string | null;
  }>,
}));

vi.mock("../src/supabase.js", () => ({
  db: () => ({
    from: (table: string) => {
      mocks.from(table);
      if (table === "promo_delta_sources") {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: mocks.sources, error: null }),
              }),
            }),
          }),
          update: (values: Record<string, unknown>) => {
            mocks.update(values);
            return { eq: mocks.updateEq };
          },
        };
      }
      if (table === "promo_capture_jobs") return { insert: mocks.insert };
      throw Error("unexpected table: " + table);
    },
  }),
}));
vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));

import { runPromoDeltaCron } from "../src/finops/promoCron.js";

const source = {
  source_id: "kaufland-promos",
  chain_code: "kaufland",
  source_url: "https://www.kaufland.bg/angebote/",
  etag: '"old-v1"',
  last_modified: null,
  last_enqueued_at: null,
};

beforeEach(() => {
  process.env.PROMO_DELTA_ENABLED = "1";
  mocks.sources = [{ ...source }];
  mocks.from.mockClear();
  mocks.insert.mockResolvedValue({ error: null }).mockClear();
  mocks.update.mockClear();
  mocks.updateEq.mockResolvedValue({ error: null }).mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, {
    status: 200, headers: { etag: '"new-v2"' },
  })));
});
afterEach(() => {
  delete process.env.PROMO_DELTA_ENABLED;
  vi.unstubAllGlobals();
});

describe("read-only FinOps delta Cron gating and durable queue", () => {
  it("does not read data or contact source sites when disabled", async () => {
    process.env.PROMO_DELTA_ENABLED = "0";
    const res = await runPromoDeltaCron();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "disabled", queued: 0 });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("enqueues changed validator once and records the successful queue time", async () => {
    const res = await runPromoDeltaCron();
    expect(await res.json()).toMatchObject({ status: "ok", queued: 1 });
    expect(mocks.insert).toHaveBeenCalledOnce();
    const job = mocks.insert.mock.calls[0]?.[0];
    expect(job).toMatchObject({ source_id: "kaufland-promos", reason: "changed", status: "queued" });
    expect(job.observation_key).toMatch(/^[a-f0-9]{64}$/);
    expect(mocks.update.mock.calls[0]?.[0].last_enqueued_at).toBeDefined();
  });

  it("does not treat a repeated queue key as a newly queued job or reset the existing job", async () => {
    mocks.insert.mockResolvedValueOnce({ error: { code: "23505" } });
    const res = await runPromoDeltaCron();
    expect(await res.json()).toMatchObject({ status: "ok", queued: 0 });
    expect(mocks.insert).toHaveBeenCalledOnce();
    expect(mocks.update.mock.calls[0]?.[0]).not.toHaveProperty("last_enqueued_at");
  });

  it("does not queue an HTTP error or advance its validator", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
    const res = await runPromoDeltaCron();
    expect(await res.json()).toMatchObject({ status: "degraded", queued: 0, errors: 1 });
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.update.mock.calls[0]?.[0]).toMatchObject({ etag: '"old-v1"', last_outcome: "error" });
  });
});
