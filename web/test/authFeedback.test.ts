import { describe, expect, it } from "vitest";
import { authIssueMessage, classifyAuthFailure, queryLoginIssue } from "../lib/authFeedback";

describe("admin authentication diagnostics", () => {
  it("recognizes the real Google provider disabled error", () => {
    expect(classifyAuthFailure("provider is not enabled")).toBe("provider_disabled");
  });
  it("recognizes rate limit without asking the user to send more emails", () => {
    expect(classifyAuthFailure("429: email rate limit exceeded")).toBe("rate_limited");
    expect(authIssueMessage("rate_limited")).toContain("влез с парола");
  });
  it("treats expired and replayed email links as expired", () => {
    expect(classifyAuthFailure("Email link is invalid or has expired")).toBe("expired_link");
  });
  it("localizes provider errors without revealing technical details", () => {
    expect(authIssueMessage("provider_disabled", "en")).toContain("Google");
    expect(authIssueMessage("rate_limited", "en")).toContain("later");
    expect(authIssueMessage("invalid_credentials", "bg")).toContain("Невалиден");
  });
  it("does not trust arbitrary error query values", () => {
    expect(queryLoginIssue("provider_disabled")).toBe("provider_disabled");
    expect(queryLoginIssue("error=<secret>")).toBe("login_failed");
    expect(queryLoginIssue(null)).toBeNull();
  });
});
