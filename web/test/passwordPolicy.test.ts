import { describe, expect, it } from "vitest";
import { isStrongPassword } from "../lib/passwordPolicy";

describe("Web password recovery policy", () => {
  it("requires mixed case, number, symbol and 8–72 characters", () => {
    expect(isStrongPassword("Abcd123!")).toBe(true);
    expect(isStrongPassword("abcd123!")).toBe(false);
    expect(isStrongPassword("ABCD123!")).toBe(false);
    expect(isStrongPassword("Abcdefg!")).toBe(false);
    expect(isStrongPassword("Abcd1234")).toBe(false);
    expect(isStrongPassword("A1!abcd")).toBe(false);
    expect(isStrongPassword("A1!" + "a".repeat(70))).toBe(false);
  });
  it("supports Unicode letter categories like backend", () => {
    expect(isStrongPassword("Абвг123!")).toBe(true);
    expect(isStrongPassword("  Abc123!")).toBe(true);
  });
});
