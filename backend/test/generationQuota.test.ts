import { describe, expect, it } from "vitest";
import { DAILY_GENERATION_LIMIT, generationQuotaExceeded } from "../src/planner/quota.js";

describe("menu generation rate limits", () => {
  it("retains the rolling 24-hour limit for ordinary users", () => {
    expect(generationQuotaExceeded(DAILY_GENERATION_LIMIT - 1, false)).toBe(false);
    expect(generationQuotaExceeded(DAILY_GENERATION_LIMIT, false)).toBe(true);
    expect(generationQuotaExceeded(DAILY_GENERATION_LIMIT + 10, false)).toBe(true);
  });
  it("does not block granted app administrators", () => {
    expect(generationQuotaExceeded(DAILY_GENERATION_LIMIT, true)).toBe(false);
    expect(generationQuotaExceeded(100, true)).toBe(false);
  });
  it("does not treat a paid user as an administrator without a DB grant", () => {
    expect(generationQuotaExceeded(11, false)).toBe(true);
  });
});
