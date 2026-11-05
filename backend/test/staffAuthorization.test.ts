import { describe, expect, it } from "vitest";
import { canStaff, canDelegate, isStaffMarker, type StaffGrant } from "../src/domain/staffRoles.js";

const owner: StaffGrant = {
  role: "owner", marker: "KYM-OWN-2D5D6D54ABAC43CD", active: true,
  permissions: [], aal: "aal2",
};
const moderator: StaffGrant = {
  role: "moderator", marker: "KYM-STAFF-26C17A4F41BA80DC", active: true,
  permissions: ["dashboard.read", "community.moderate"], aal: "aal2",
};

describe("staff authorization", () => {
  it("does not mistake the public marker for authentication", () => {
    expect(canStaff({ ...owner, aal: "aal1" }, "staff.manage")).toBe(false);
    expect(canStaff({ ...owner, active: false }, "staff.manage")).toBe(false);
    expect(canStaff({ ...owner, marker: "" }, "staff.manage")).toBe(false);
    expect(canStaff({ ...owner, marker: "KYM-OWN-ATTACKER" }, "staff.manage")).toBe(false);
    expect(isStaffMarker(owner.marker)).toBe(true);
    expect(isStaffMarker(moderator.marker)).toBe(true);
  });
  it("restricts moderators and support users to explicitly assigned work", () => {
    expect(canStaff(moderator, "community.moderate")).toBe(true);
    expect(canStaff(moderator, "dashboard.read")).toBe(true);
    expect(canStaff(moderator, "billing.grant")).toBe(false);
    expect(canStaff(moderator, "staff.manage")).toBe(false);
    expect(canStaff({ ...moderator, permissions: ["billing.grant"] }, "billing.grant")).toBe(false);
    expect(canStaff({ ...moderator, role: "support", permissions: ["community.moderate"] }, "community.moderate")).toBe(false);
    expect(canStaff(null, "dashboard.read")).toBe(false);
  });
  it("only an MFA-authenticated owner can manage roles, entitlements or shutdown", () => {
    expect(canStaff(owner, "staff.manage")).toBe(true);
    expect(canStaff(owner, "billing.grant")).toBe(true);
    expect(canStaff(owner, "platform.shutdown")).toBe(true);
    expect(canStaff({ ...owner, role: "administrator", permissions: ["staff.manage", "platform.shutdown"] }, "staff.manage")).toBe(false);
    expect(canStaff({ ...owner, role: "administrator", permissions: ["platform.shutdown"] }, "platform.shutdown")).toBe(false);
  });
  it("never permits appointment of another owner or protected delegation", () => {
    expect(canDelegate("administrator", ["dashboard.read", "recipes.review"])).toBe(true);
    expect(canDelegate("moderator", ["community.moderate"])).toBe(true);
    expect(canDelegate("moderator", ["dashboard.read", "billing.grant"])).toBe(false);
    expect(canDelegate("owner", [])).toBe(false);
    expect(canDelegate("administrator", ["staff.manage"])).toBe(false);
    expect(canDelegate("administrator", ["platform.shutdown"])).toBe(false);
    expect(canDelegate("moderator", ["recipes.review"])).toBe(false);
  });
});
