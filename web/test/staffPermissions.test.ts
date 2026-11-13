import { beforeEach, describe, expect, it, vi } from "vitest";
const { getUser, rpc, getAuthenticatorAssuranceLevel } = vi.hoisted(() => ({
  getUser: vi.fn(), rpc: vi.fn(), getAuthenticatorAssuranceLevel: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`redirect:${url}`); },
}));
vi.mock("../lib/supabase", () => ({
  sessionClient: async () => ({
    auth: { getUser, mfa: { getAuthenticatorAssuranceLevel } },
    rpc,
  }),
}));
import { requireStaff, requireStaffMember } from "../lib/staff";

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: {
    id: "owner-user", email: "owner@example.test", email_confirmed_at: "2026-11-05",
  } }, error: null });
  rpc.mockImplementation(async (name: string) => name === "my_staff_profile"
    ? { data: [{ role: "owner", staff_marker: "KYM-OWN-0123456789ABCDEF", permissions: [] }], error: null }
    : { data: true, error: null });
  getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal2" }, error: null });
});
describe("privileged staff pages", () => {
  it("requires a verified user and a real private staff grant", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(requireStaffMember()).rejects.toThrow("redirect:/admin/login");
    rpc.mockResolvedValueOnce({ data: [], error: null });
    await expect(requireStaffMember()).rejects.toThrow("redirect:/admin/login?denied=1");
    rpc.mockResolvedValueOnce({ data: [{ role: "owner", staff_marker: "not-a-grant", permissions: [] }], error: null });
    await expect(requireStaffMember()).rejects.toThrow("redirect:/admin/login?denied=1");
  });
  it("redirects enrolled staff without second-factor authentication to MFA", async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValueOnce({ data: { currentLevel: "aal1" }, error: null });
    await expect(requireStaff("dashboard.read")).rejects.toThrow("redirect:/admin/mfa");
  });
  it("denies a missing capability even with an apparently correct marker", async () => {
    rpc.mockImplementation(async name => name === "my_staff_profile"
      ? { data: [{ role: "moderator", staff_marker: "KYM-STAFF-0123456789ABCDEF", permissions: ["community.moderate"] }], error: null }
      : { data: false, error: null });
    await expect(requireStaff("billing.grant")).rejects.toThrow("redirect:/admin/login?denied=1");
  });
  it("denies a revoked or expired administrator session even if the JWT is still valid", async () => {
    rpc.mockImplementation(async (name: string) => name === "my_staff_profile"
      ? { data: [{ role: "owner", staff_marker: "KYM-OWN-0123456789ABCDEF", permissions: [] }], error: null }
      : { data: false, error: null });
    await expect(requireStaff("dashboard.read")).rejects.toThrow("redirect:/admin/login?denied=1");
    expect(rpc).toHaveBeenCalledWith("staff_session_live");
    expect(rpc).not.toHaveBeenCalledWith("staff_can", { p_capability: "dashboard.read" });
  });
  it("accepts allowed, freshly MFA-verified staff only", async () => {
    await expect(requireStaff("dashboard.read")).resolves.toMatchObject({
      email: "owner@example.test", role: "owner", marker: "KYM-OWN-0123456789ABCDEF",
    });
    expect(rpc).toHaveBeenCalledWith("staff_session_live");
    expect(rpc).toHaveBeenCalledWith("staff_can", { p_capability: "dashboard.read" });
  });
});
