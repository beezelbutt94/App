import { describe, expect, it } from "vitest";
import { redactContext, redactSecrets } from "../src/security/redact.js";

describe("error reporting must never persist credentials", () => {
  it("removes cookie headers and secret-bearing bearer values", () => {
    const message = "Cookie: access=private-session; refresh=private-token\n" +
      "Set-Cookie: sb-session=private-session; Path=/; HttpOnly\n" +
      "Authorization: Bearer private-jwt";
    const redacted = redactSecrets(message);
    expect(redacted).not.toContain("private-session");
    expect(redacted).not.toContain("private-token");
    expect(redacted).not.toContain("private-jwt");
    expect(redacted).toContain("[REDACTED]");
  });
  it("redacts credential-like provider error key=value pairs", () => {
    const redacted = redactSecrets(
      "refresh_token=private-refresh id_token=private-id client_secret=private-secret session_token=private-session");
    for (const value of ["private-refresh", "private-id", "private-secret", "private-session"])
      expect(redacted).not.toContain(value);
  });
  it("recursively redacts sensitive keyed payloads, keeping ordinary diagnostic metadata", () => {
    const value = {
      request: {
        cookie: "session=private-cookie",
        refreshToken: "private-refresh",
        id_token: "private-id",
        setCookie: "private-set-cookie",
        sessionToken: "private-session",
        sentryDsn: "private-dsn",
        code: "invalid",
      },
    };
    const result = JSON.stringify(redactContext(value));
    for (const part of ["private-cookie", "private-refresh", "private-id", "private-set-cookie",
      "private-session", "private-dsn"]) expect(result).not.toContain(part);
    expect(result).toContain('"code":"invalid"');
  });
});
