import { describe, expect, it } from "vitest";
import { aiBillingProblem, fingerprint } from "../src/observability.js";

describe("AI billing errors", () => {
  const gateway = (id: string) => `403 {"error":{"message":"Free tier users do not have access to this model.","generationId":"${id}"}}`;
  it("maps every gateway 'free tier' refusal to one fixed message, so they group on one row", () => {
    const a = aiBillingProblem(gateway("gen_01AAA"))!, b = aiBillingProblem(gateway("gen_01BBB"))!;
    expect(a).toContain("no paid credit");
    expect(fingerprint(new Error(a), "cron/normalize")).toBe(fingerprint(new Error(b), "cron/normalize"));
  });
  it("recognises a low Anthropic balance and leaves other errors alone", () => {
    expect(aiBillingProblem('400 {"message":"Your credit balance is too low to access the Anthropic API."}')).toContain("Anthropic");
    expect(aiBillingProblem("load offers: canceling statement due to statement timeout")).toBeNull();
  });
});
