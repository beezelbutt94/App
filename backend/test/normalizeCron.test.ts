import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { structureProducts, reportError, rpc } = vi.hoisted(() => ({ structureProducts: vi.fn(), reportError: vi.fn(), rpc: vi.fn() }));
vi.mock("../src/env.js", () => ({ env: () => ({ CRON_SECRET: "x".repeat(32) }) }));
vi.mock("../src/ai/agents.js", () => ({ structureProducts }));
vi.mock("../src/observability.js", () => ({ reportError }));
vi.mock("../src/board/admin.js", () => ({ createMarketingDraft: vi.fn() }));
vi.mock("../src/planner/data.js", () => ({ loadIngredients: async () => new Map() }));
vi.mock("../src/supabase.js", () => ({
  db: () => ({ rpc }),
  must: (r: { data: unknown; error: unknown }) => { if (r.error) throw new Error("db"); return r.data; },
}));
import { AiError } from "../src/ai/client.js";
import { createMarketingDraft } from "../src/board/admin.js";
import { GET } from "../api/cron/normalize.js";

const call = () => GET(new Request("https://api.example.com/api/cron/normalize", { headers: { authorization: `Bearer ${"x".repeat(32)}` } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AI_NORMALIZATION_ENABLED", "1");
  rpc.mockResolvedValue({ data: [{ id: "p1", chain_code: "lidl", raw_name: "Ориз 1 кг", price_eur: 2 }], error: null });
});

afterEach(() => vi.unstubAllEnvs());

describe("daily product normalisation", () => {
  it.each([undefined, "", "0"])("does not contact AI or the database when opt-in is %s", async (flag) => {
    vi.stubEnv("AI_NORMALIZATION_ENABLED", flag);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "disabled", reason: "ai_normalization_not_enabled" });
    expect(rpc).not.toHaveBeenCalled();
    expect(structureProducts).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("skips quietly with one warning when no AI provider is available", async () => {
    structureProducts.mockRejectedValue(new AiError("unavailable", "Free tier users do not have access to this model"));
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "skipped", reason: "ai_unavailable" });
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls[0]![1]).toMatchObject({ level: "warning" });
  });

  it("still reports a real failure as an error", async () => {
    structureProducts.mockRejectedValue(new Error("bad response shape"));
    const response = await call();
    expect(response.status).toBe(500);
    expect(reportError.mock.calls[0]![1]).toEqual({ route: "cron/normalize" });
  });

  it("refuses a caller without the cron secret", async () => {
    const response = await GET(new Request("https://api.example.com/api/cron/normalize"));
    expect(response.status).toBe(401);
    expect(structureProducts).not.toHaveBeenCalled();
  });
});

describe("existing board schedule", () => {
  const board = () => GET(new Request("https://api.example.com/api/cron/normalize?job=board", {
    headers: { authorization: "Bearer " + "x".repeat(32) },
  }));

  it("does no work when disabled", async () => {
    vi.stubEnv("BOARD_CMO_SCHEDULED", "0");
    expect(await (await board()).json()).toEqual({status: "disabled"});
    expect(createMarketingDraft).not.toHaveBeenCalled();
    expect(structureProducts).not.toHaveBeenCalled();
  });

  it.each([undefined, "1", "unexpected", "0"])("defaults to read only with flag %s", async flag => {
    vi.stubEnv("BOARD_CMO_SCHEDULED", "1");
    vi.stubEnv("BOARD_CMO_DRY_RUN", flag);
    const dryRun = flag !== "0";
    vi.mocked(createMarketingDraft).mockResolvedValueOnce({ status: dryRun ? "dry_run" : "duplicate", published: false });
    expect((await board()).status).toBe(200);
    expect(createMarketingDraft).toHaveBeenCalledWith({dryRun});
    expect(structureProducts).not.toHaveBeenCalled();
  });

  it("reports failed submissions without exposing details", async () => {
    vi.stubEnv("BOARD_CMO_SCHEDULED", "1");
    vi.mocked(createMarketingDraft).mockRejectedValueOnce(new Error("private diagnostic"));
    const response = await board();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private diagnostic");
    expect(reportError).toHaveBeenCalledTimes(1);
  });
});
