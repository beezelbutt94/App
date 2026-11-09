import { describe, expect, it } from "vitest";
import { signupOutcome } from "../lib/signupOutcome";
import { loginCopy } from "../lib/loginCopy";

describe("public signup acknowledgement", () => {
  it("does not treat a sessionless success as proof of email delivery", () => {
    expect(signupOutcome(null, null)).toBe("accepted");
  });
  it("preserves the same acknowledgement for explicit duplicate responses", () => {
    for (const code of ["user_already_exists", "email_exists"]) {
      expect(signupOutcome(null, { code, message: "already registered" })).toBe("accepted");
    }
  });
  it("redirects only when a session exists and there is no error", () => {
    expect(signupOutcome({ access_token: "test" }, null)).toBe("authenticated");
    expect(signupOutcome({}, { code: "over_email_send_rate_limit", message: "rate limited" })).toBe("failed");
  });
  it.each(["over_email_send_rate_limit", "email_address_not_authorized", "unexpected_failure"])(
    "does not acknowledge a failed signup (%s)", code => {
      expect(signupOutcome(null, { code, message: "provider failure" })).toBe("failed");
    },
  );
  it("explains missing mail and offers existing account recovery in both languages", () => {
    expect(loginCopy.bg.registrationSuccess).toContain("не се изпраща ново писмо");
    expect(loginCopy.bg.registrationSuccess).toContain("не потвърждава");
    expect(loginCopy.en.registrationSuccess).toContain("does not confirm email dispatch or delivery");
    expect(loginCopy.en.registrationSuccess).toContain("reset your password");
  });
});
