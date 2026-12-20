import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceLabel } from "../src/brochure-sources.js";
import { createMarketingDraft } from "../src/board/admin.js";

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  existing: false,
  rpc: vi.fn(),
  insert: vi.fn(),
}));

vi.mock("../src/supabase.js", () => ({
  must: (result: { data: unknown, error?: unknown }) => {
    if (result.error) throw new Error("read failed");
    return result.data;
  },
  db: () => ({
    rpc: state.rpc,
    from(table: string) {
      if (table === "media_library") return {
        select() { return this; }, eq() { return this; }, lte() { return this; }, gte() { return this; },
        order() { return this; }, limit: async () => ({ data: state.rows }),
      };
      if (table !== "board_content_drafts") throw new Error("unexpected table");
      return {
        select() { return this; }, eq() { return this; },
        maybeSingle: async () => ({ data: state.existing ? { id: "seen" } : null }),
        insert: state.insert,
      };
    },
  }),
}));

const today = "2026-12-20";
const source = {
  kind: "brochure",
  status: "published",
  source_label: "Kaufland (официален сайт)",
  source_url: "https://leaflets.kaufland.com/bg-BG/BG_bg_Magazine4_1000_BG51-OC4/ar/1000",
  valid_from: "2026-12-15",
  valid_to: "2027-01-03",
  description: evidenceLabel("2026-12-15", "2027-01-03"),
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(today + "T12:00:00Z"));
  state.rows = [source];
  state.existing = false;
  state.rpc.mockReset().mockResolvedValue({data: "slot"});
  state.insert.mockReset().mockResolvedValue({error: null});
});

afterEach(() => { vi.useRealTimers(); });

describe("weekly brochure submission", () => {
  it("uses no quota and writes nothing for preview, no input or duplicate", async () => {
    await expect(createMarketingDraft({dryRun: true})).resolves.toMatchObject({ status: "dry_run" });
    state.existing = true;
    await expect(createMarketingDraft({dryRun: false})).resolves.toMatchObject({ status: "duplicate" });
    state.rows = [];
    await expect(createMarketingDraft({dryRun: false})).resolves.toMatchObject({ status: "no_verified_issue" });
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.insert).not.toHaveBeenCalled();
  });

  it("claims one slot and retries the same pending draft on 429 and 503", async () => {
    for (const status of [429,503]) state.insert.mockResolvedValueOnce({status,error: {code: "retry"}});
    const result = createMarketingDraft({dryRun: false});
    await vi.runAllTimersAsync();
    await expect(result).resolves.toMatchObject({status: "pending", published: false});
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith("board_claim_cmo_run");
    expect(state.insert).toHaveBeenCalledTimes(3);
    const first = state.insert.mock.calls[0]![0];
    expect(first).toMatchObject({status: "pending",cost_status: "uncosted",costing: null});
    expect(state.insert.mock.calls.map(([d]) => d)).toEqual([first,first,first]);
  });

  it("does not overwrite a competing or reviewed draft", async () => {
    state.insert.mockResolvedValueOnce({status: 409, error: {code: "23505"}});
    await expect(createMarketingDraft({dryRun: false})).resolves.toEqual({status: "duplicate",published: false});
    expect(state.insert).toHaveBeenCalledTimes(1);
  });

  it("stops when the daily allowance is exhausted", async () => {
    state.rpc.mockResolvedValueOnce({data: null});
    await expect(createMarketingDraft({dryRun: false})).rejects.toMatchObject({status: 429});
    expect(state.insert).not.toHaveBeenCalled();
  });
});
