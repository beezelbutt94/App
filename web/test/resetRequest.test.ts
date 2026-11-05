import { describe, expect, it } from "vitest";
import { normalizedResetEmail } from "../lib/resetRequest";

describe("password recovery request validation", () => {
  it("trims a valid address without changing the user's spelling", () => {
    expect(normalizedResetEmail("  Someone.Name+tag@example.com  ")).toBe("Someone.Name+tag@example.com");
  });

  it.each(["", "  ", "not-an-email", "@example.com", "person@", "a b@example.com", "person@example..com"])(
    "rejects invalid or incomplete recovery addresses: %s", address => {
      expect(normalizedResetEmail(address)).toBeNull();
    },
  );

  it("accepts non-ASCII local parts and valid international domains", () => {
    expect(normalizedResetEmail("петър@пример.бг")).toBe("петър@пример.бг");
  });
});
