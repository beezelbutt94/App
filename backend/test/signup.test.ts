import { describe, expect, it } from "vitest";
import { clientAddress, hashAddress, isStrongPassword } from "../src/signup.js";

describe("sign-up", () => {
  it("applies the app's password policy, Cyrillic included", () => {
    expect(isStrongPassword("Kartof1!")).toBe(true);
    expect(isStrongPassword("Картоф1!")).toBe(true);
    expect(isStrongPassword("kartof1!")).toBe(false);
    expect(isStrongPassword("KARTOF1!")).toBe(false);
    expect(isStrongPassword("Kartofi!")).toBe(false);
    expect(isStrongPassword("Kartof12")).toBe(false);
    expect(isStrongPassword("Ka1!")).toBe(false);
    expect(isStrongPassword(`Aa1!${"x".repeat(80)}`)).toBe(false);
  });

  it("limits by the caller's address without storing it", () => {
    const request = new Request("https://api.example/api/auth/signup", { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
    expect(clientAddress(request)).toBe("203.0.113.7");
    expect(hashAddress("203.0.113.7")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAddress("203.0.113.7")).not.toContain("203");
  });
});
