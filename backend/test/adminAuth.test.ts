import { describe, expect, it } from "vitest";
import { allowedDashboardEmail } from "../src/adminAuth.js";

describe("dashboard authorization allowlist", () => {
  it("requires an explicitly allowlisted email, not mere app premium status", () => {
    expect(allowedDashboardEmail("admin@example.com", "owner@example.com, ADMIN@example.com ")).toBe(true);
    expect(allowedDashboardEmail("other@example.com", "owner@example.com,admin@example.com")).toBe(false);
  });
  it("rejects empty or prefix matching emails", () => {
    expect(allowedDashboardEmail(null, "admin@example.com")).toBe(false);
    expect(allowedDashboardEmail("admin@example.com.attacker.org", "admin@example.com")).toBe(false);
    expect(allowedDashboardEmail("admin@example.com", "")).toBe(false);
  });
});
