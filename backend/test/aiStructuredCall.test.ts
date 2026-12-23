import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const recordUsage = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../src/observability.js", () => ({ recordUsage }));

/** One Messages API answer, as the API sends it. */
function answer(text: string, stopReason: string) {
  return new Response(JSON.stringify({
    id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: stopReason, stop_sequence: null,
    content: [{ type: "text", text }], usage: { input_tokens: 1200, output_tokens: 3400 },
  }), { status: 200, headers: { "content-type": "application/json", "request-id": "req_1" } });
}

const fetchMock = vi.fn<typeof fetch>();
const saved = { ...process.env };
beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_test_key_for_unit_tests",
    PUBLIC_BASE_URL: "https://api.example", CRON_SECRET: "cron-secret-for-tests",
    ANTHROPIC_API_KEY: "test-anthropic-key", AI_PROVIDER: "anthropic",
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterAll(() => { process.env = saved; vi.unstubAllGlobals(); });
beforeEach(() => { fetchMock.mockReset(); recordUsage.mockClear(); });

const Schema = z.object({ tips: z.array(z.string()).max(2), servings: z.number().positive() });
const call = async () => {
  const { structuredCall } = await import("../src/ai/client.js");
  return structuredCall({ schema: Schema, system: "s", user: "u", effort: "low", usage: { agent: "chef" } });
};

describe("structuredCall", () => {
  it("returns a valid answer and costs it", async () => {
    fetchMock.mockResolvedValue(answer(JSON.stringify({ tips: ["a"], servings: 2 }), "end_turn"));
    await expect(call()).resolves.toEqual({ tips: ["a"], servings: 2 });
    expect(recordUsage).toHaveBeenCalledWith({ agent: "chef" }, "claude-opus-5-5", expect.objectContaining({ output_tokens: 3400 }), "end_turn");
  });

  it("reports a cut-off answer as truncated (so the planner retries shorter) and still costs it", async () => {
    fetchMock.mockResolvedValue(answer('{"tips": ["a", "b', "max_tokens"));
    await expect(call()).rejects.toMatchObject({ name: "Error", reason: "truncated" });
    expect(recordUsage).toHaveBeenCalledTimes(1);
  });

  it("reports a refusal as a refusal and still costs it", async () => {
    fetchMock.mockResolvedValue(answer("I can't help with that.", "refusal"));
    await expect(call()).rejects.toMatchObject({ reason: "refusal" });
    expect(recordUsage).toHaveBeenCalledTimes(1);
  });

  it("reports JSON that breaks the schema's own limits as unparseable and still costs it", async () => {
    fetchMock.mockResolvedValue(answer(JSON.stringify({ tips: ["a", "b", "c"], servings: 0 }), "end_turn"));
    const { AiError } = await import("../src/ai/client.js");
    const err = await call().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as InstanceType<typeof AiError>).reason).toBe("unparseable");
    expect(recordUsage).toHaveBeenCalledTimes(1);
  });
});

describe("structuredCall under a deadline", () => {
  it("does not start a call with too little time left", async () => {
    const { withAiDeadline } = await import("../src/ai/client.js");
    await expect(withAiDeadline(Date.now() + 2_000, call)).rejects.toMatchObject({ reason: "timeout" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stops a hung call at the deadline and reports a timeout, not an outage", async () => {
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      const signal = (init as RequestInit).signal!;
      signal.addEventListener("abort", () => reject(signal.reason ?? new DOMException("aborted", "AbortError")));
    }));
    const { aiUnavailable, withAiDeadline } = await import("../src/ai/client.js");
    const started = Date.now();
    const err = await withAiDeadline(Date.now() + 5_500, call).catch((e: unknown) => e);
    expect(err).toMatchObject({ reason: "timeout" });
    expect(aiUnavailable(err)).toBe(false);
    expect(Date.now() - started).toBeLessThan(9_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  }, 15_000);
});

