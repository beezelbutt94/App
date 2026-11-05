import { describe, expect, it } from "vitest";
import { loginCopy } from "../lib/loginCopy";

describe("public email onboarding localization", () => {
  it("makes registration explicit in both supported languages", () => {
    expect(loginCopy.bg.signupLink).toContain("Регистрирай");
    expect(loginCopy.en.signupLink).toContain("Create");
    expect(loginCopy.en.headingRegister).toBe("Create your KoShiYam account");
  });

  it("explains confirmation and minimum password strength in English", () => {
    expect(loginCopy.en.registrationSuccess).toContain("email");
    expect(loginCopy.en.weakPassword).toContain("8");
  });

  it("keeps the existing Bulgarian sign-in copy", () => {
    expect(loginCopy.bg.headingLogin).toBe("Вход в КоШиЯм");
    expect(loginCopy.bg.google).toBe("Продължи с Google");
  });
});
