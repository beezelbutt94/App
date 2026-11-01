import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { AiError, aiUnavailable, providers } from "../src/ai/client.js";
import { costUsd } from "../src/observability.js";

function apiError(status: number, message: string) {
  return Anthropic.APIError.generate(status, { type: "error", error: { type: "x", message } }, message, new Headers());
}

describe("aiUnavailable", () => {
  it("recognises an exhausted credit balance (the 28 Oct outage)", () => {
    expect(aiUnavailable(apiError(400, "Your credit balance is too low to access the Anthropic API."))).toBe(true);
  });

  it("recognises a bad key, rate limits and overload", () => {
    for (const status of [401, 403, 429, 500, 529]) expect(aiUnavailable(apiError(status, "nope"))).toBe(true);
  });

  it("leaves real request errors and our own bugs alone", () => {
    expect(aiUnavailable(apiError(400, "messages: field required"))).toBe(false);
    expect(aiUnavailable(new Error("TypeError somewhere"))).toBe(false);
  });

  it("treats a missing gateway sign-in and a 402 (no gateway credit) as unavailable", () => {
    expect(aiUnavailable(new AiError("unavailable", "no token"))).toBe(true);
    expect(aiUnavailable(apiError(402, "Insufficient funds"))).toBe(true);
    expect(aiUnavailable(new AiError("refusal", "declined"))).toBe(false);
  });
});

describe("providers", () => {
  it("falls back from Anthropic to Vercel AI Gateway, or uses the gateway alone without a key", () => {
    expect(providers({ AI_PROVIDER: "auto", ANTHROPIC_API_KEY: "sk-ant-x" })).toEqual(["anthropic", "gateway"]);
    expect(providers({ AI_PROVIDER: "auto" })).toEqual(["gateway"]);
    expect(providers({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-x" })).toEqual(["anthropic"]);
    expect(providers({ AI_PROVIDER: "gateway", ANTHROPIC_API_KEY: "sk-ant-x" })).toEqual(["gateway"]);
  });

  it("prices gateway model names like the direct ones", () => {
    expect(costUsd("anthropic/claude-sonnet-5.5", 1_000_000, 0)).toBe(costUsd("claude-sonnet-5-5", 1_000_000, 0));
  });
});
