import { describe, expect, it } from "vitest";
import { accountModeFromQuery } from "../lib/loginRouteMode";

describe("account deep link mode", () => {
  it("honors registration links even if a client is already on the login route", () => {
    expect(accountModeFromQuery(new URLSearchParams())).toBe("login");
    expect(accountModeFromQuery(new URLSearchParams("mode=register"))).toBe("register");
    expect(accountModeFromQuery(new URLSearchParams("mode=login"))).toBe("login");
  });
  it("never treats attacker-controlled unrelated values as registration", () => {
    expect(accountModeFromQuery(new URLSearchParams("mode=admin"))).toBe("login");
    expect(accountModeFromQuery(new URLSearchParams("mode=register%2F.."))).toBe("login");
  });
});
