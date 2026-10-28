import { describe, expect, it } from "vitest";
import { costUsd, fingerprint, toError } from "../src/observability.js";

describe("observability", () => {
  it("prices tokens per model", () => {
    expect(costUsd("claude-opus-5-5", 1_000_000, 100_000)).toBeCloseTo(4 + 2, 6);
    expect(costUsd("unknown-model", 1_000_000, 0)).toBeCloseTo(4, 6); // costed as the default model
  });

  it("groups repeats of the same error regardless of ids and numbers", () => {
    const a = fingerprint(new Error("menu 3f2a9c1e-1111-2222-3333-444455556666 failed after 3 tries"), "plan");
    const b = fingerprint(new Error("menu 9b8c7d6e-aaaa-bbbb-cccc-ddddeeeeffff failed after 2 tries"), "plan");
    const c = fingerprint(new Error("stripe timeout"), "plan");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("keeps the message of a Supabase error object", () => {
    expect(toError({ message: "permission denied for table menus", code: "42501" }).message).toBe("permission denied for table menus");
    expect(toError("boom").message).toBe("boom");
  });
});
