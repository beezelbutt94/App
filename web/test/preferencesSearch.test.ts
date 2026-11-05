import { describe, expect, it } from "vitest";
import { cleanStoreOrPantrySearch } from "../lib/preferencesSearch";

describe("preferences search input", () => {
  it("accepts Bulgarian search terms and strips ILIKE wildcard characters", () => {
    expect(cleanStoreOrPantrySearch("  кисело%_мляко  ")).toBe("киселомляко");
    expect(cleanStoreOrPantrySearch("  Варна  ")).toBe("Варна");
  });

  it("prevents wildcard and escape characters from controlling a product search", () => {
    expect(cleanStoreOrPantrySearch("%_\\")).toBe("");
    expect(cleanStoreOrPantrySearch(null)).toBe("");
    expect(cleanStoreOrPantrySearch(["ориз"])).toBe("");
  });

  it("limits input size", () => {
    expect(cleanStoreOrPantrySearch("б".repeat(120))).toHaveLength(70);
  });
});
