import { describe, expect, it } from "vitest";
import { parsePremiumCommand } from "../lib/premiumGrant";

describe("founder Premium entitlement operations", () => {
  it("normalizes an approved grant with a bounded duration and written reason", () => {
    expect(parsePremiumCommand({
      operation: "grant", email: " Example@Mail.com ", days: "30",
      reason: "Customer support compensation",
    })).toEqual({ operation: "grant", email: "example@mail.com",
      days: 30, reason: "Customer support compensation" });
  });
  it("rejects ambiguous, overlong or infinite grants", () => {
    for (const days of ["0", "-1", "366", "Infinity", "1.5", "1e3", ""]) {
      expect(() => parsePremiumCommand({ operation: "grant",
        email: "user@example.test", days, reason: "Support compensation" })).toThrow();
    }
  });
  it("requires a confirmed-purpose reason and an exact email", () => {
    for (const email of ["", "invalid", "a@b", "two@@example.com"]) {
      expect(() => parsePremiumCommand({ operation: "grant", email,
        days: "7", reason: "Customer compensation" })).toThrow();
    }
    expect(() => parsePremiumCommand({operation:"grant",email:"user@example.test",
      days:"30",reason:"x"})).toThrow();
  });
  it("allows revocation without supplying a duration, but still requires a reason", () => {
    expect(parsePremiumCommand({ operation:"revoke",email:"user@example.test",
      reason:"The authorized grant has ended",days:"" })).toEqual({
      operation:"revoke",email:"user@example.test",reason:"The authorized grant has ended",days:null,
    });
  });
  it("rejects unknown operations instead of treating them as grants", () => {
    expect(() => parsePremiumCommand({operation:"delete",email:"user@example.test",days:"30",
      reason:"Not an authorized command"})).toThrow();
  });
});
