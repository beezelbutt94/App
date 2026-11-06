import { describe, expect, it } from "vitest";
import { staffDashboardLinks, staffCanSeeFinancials } from "../lib/staffNav";
import type { StaffIdentity } from "../lib/staff";

const base: StaffIdentity = {
  email: "staff@example.invalid",
  role: "moderator",
  marker: "KYM-STAFF-0123456789ABCDEF",
  permissions: ["dashboard.read", "community.moderate", "tickets.manage"],
};

describe("privileged staff dashboard navigation", () => {
  it("gives moderators only moderation navigation, not financial or founder features", () => {
    const urls = staffDashboardLinks(base).map(link => link.href);
    expect(urls).toContain("/admin/community");
    expect(urls).not.toContain("/admin/board");
    expect(urls).not.toContain("/admin/team");
    expect(urls).not.toContain("/admin/media");
    expect(staffCanSeeFinancials(base)).toBe(false);
  });
  it("never shows team management to a staff administrator even with unrelated permissions", () => {
    const user: StaffIdentity = { ...base, role: "administrator",
      permissions: ["dashboard.read", "billing.read", "catalog.review"] };
    expect(staffCanSeeFinancials(user)).toBe(true);
    expect(staffDashboardLinks(user).map(link=>link.href)).toContain("/admin/media");
    expect(staffDashboardLinks(user).map(link=>link.href)).not.toContain("/admin/team");
  });
  it("exposes owner controls to the verified owner only", () => {
    const user: StaffIdentity = { ...base, role: "owner", permissions: [] };
    expect(staffCanSeeFinancials(user)).toBe(true);
    expect(staffDashboardLinks(user).map(link=>link.href)).toContain("/admin/team");
  });
});
