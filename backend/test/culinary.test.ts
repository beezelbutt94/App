import { describe, expect, it } from "vitest";
import { CUISINES, DIFFICULTIES, difficultyRank, normaliseDifficulty } from "../src/domain/culinary.js";

describe("culinary taxonomy", () => {
  it("orders the four tiers from novice to master chef", () => {
    expect(DIFFICULTIES).toEqual(["novice", "moderate", "test_of_skill", "master_chef"]);
    expect(difficultyRank("novice")).toBeLessThan(difficultyRank("master_chef"));
  });

  it("keeps novice to recipes of 20 minutes or less", () => {
    expect(normaliseDifficulty("novice", 15)).toBe("novice");
    expect(normaliseDifficulty("novice", 20)).toBe("novice");
    expect(normaliseDifficulty("novice", 45)).toBe("moderate");
    expect(normaliseDifficulty("master_chef", 10)).toBe("master_chef"); // hard but quick stays hard
  });

  it("puts Bulgarian cooking first", () => {
    expect(CUISINES[0]).toBe("bulgarian");
  });
});
