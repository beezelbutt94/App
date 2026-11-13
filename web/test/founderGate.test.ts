import { afterEach, describe, expect, it, vi } from "vitest";
import { FOUNDER_EMAIL, adminGate, isAdmin } from "../lib/adminAccess";
import { isoDate, money, uuid } from "../lib/founderAdmin";

afterEach(() => vi.unstubAllEnvs());

describe("the admin dashboard belongs to the founder only", () => {
  it("admits the founder's confirmed account and nobody else, whatever the deployment sets", () => {
    vi.stubEnv("ADMIN_EMAILS", "second@example.com,bigar1234@gmail.com");
    expect(isAdmin(FOUNDER_EMAIL)).toBe(true);
    expect(isAdmin("BIGAR1234@gmail.com")).toBe(true);
    expect(isAdmin("second@example.com")).toBe(false);
    expect(adminGate("/admin/people", { email: "second@example.com", email_confirmed_at: "2026-11-01" })).toBe("/admin/login?denied=1");
    expect(adminGate("/admin/finance", { email: FOUNDER_EMAIL, email_confirmed_at: null })).toBe("/admin/login?denied=1");
    expect(adminGate("/admin/finance", { email: FOUNDER_EMAIL, email_confirmed_at: "2026-11-01" })).toBeNull();
    expect(adminGate("/admin/people", null)).toBe("/admin/login");
  });
});

describe("dashboard input helpers", () => {
  it("accepts only real dates and ids", () => {
    expect(isoDate("2026-11-12")).toBe("2026-11-12");
    for (const bad of ["2026-13-01", "12.11.2026", "2026-11-12' or 1=1", null]) expect(isoDate(bad)).toBeNull();
    expect(uuid("00000000-0000-4000-8000-0000000000a1")).toBe("00000000-0000-4000-8000-0000000000a1");
    expect(uuid("../../etc")).toBeNull();
  });
  it("never shows an unknown tax figure as zero", () => {
    expect(money(null)).toContain("задай");
    expect(money(2208)).toContain("22,08");
  });
});
