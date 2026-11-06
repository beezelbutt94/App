import { describe, expect, it } from "vitest";
import { registrationProfile } from "../lib/registrationProfile";
import { isStrongPassword } from "../lib/passwordPolicy";

describe("registration details", () => {
  it("preserves Bulgarian names and trims the public profile", () => {
    expect(registrationProfile("  Петър Христов  ", "  Пешката  ")).toEqual({ full_name: "Петър Христов", nickname: "Пешката" });
  });
  it.each([["", "nick"], ["Name", " "], ["A".repeat(101), "nick"], ["Name", "x".repeat(41)], ["Name\u0000", "nick"], ["Name", "nick\u200b"]])(
    "rejects invalid profile fields", (name, nickname) => expect(registrationProfile(name, nickname)).toBeNull(),
  );
  it("accepts the maximum field lengths", () => {
    expect(registrationProfile("A".repeat(100), "x".repeat(40))).not.toBeNull();
  });
  it.each(["&", "$", "#", "@", "!"])("accepts requested special character %s", symbol => {
    expect(isStrongPassword("Abcdef1" + symbol)).toBe(true);
  });
  it.each(["Abcde1!", "abcdef1!", "ABCDEF1!", "Abcdefg!", "Abcdef12", "Abcdef1 "])(
    "rejects a missing password requirement", password => expect(isStrongPassword(password)).toBe(false),
  );
});
