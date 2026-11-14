import { describe, expect, it } from "vitest";
import { sofiaRewardMonth } from "../src/planner/shareReward.js";

describe("monthly share reward", () => {
  it("rolls over at midnight in Sofia in winter", () => {
    expect(sofiaRewardMonth(new Date("2026-12-31T21:59:59Z"))).toBe("2026-12-01");
    expect(sofiaRewardMonth(new Date("2026-12-31T22:00:00Z"))).toBe("2027-01-01");
  });
  it("uses the summer offset when daylight saving is in effect", () => {
    expect(sofiaRewardMonth(new Date("2026-06-30T20:59:59Z"))).toBe("2026-06-01");
    expect(sofiaRewardMonth(new Date("2026-06-30T21:00:00Z"))).toBe("2026-07-01");
  });
});
