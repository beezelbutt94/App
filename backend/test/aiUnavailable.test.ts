import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { aiUnavailable } from "../src/ai/client.js";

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
});
