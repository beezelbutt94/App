import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, rpc, requireStaff } = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), requireStaff: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`redirect:${url}`); } }));
vi.mock("../lib/staff", () => ({ requireStaff }));
vi.mock("../lib/supabase", () => ({
  sessionClient: async () => ({ auth: { getUser }, rpc }),
}));
import { requireAdmin } from "../lib/admin";

beforeEach(() => {
  vi.clearAllMocks();
  requireStaff.mockResolvedValue({ email: "moderator@example.test", role: "moderator", marker: "KYM-STAFF-0123456789ABCDEF" });
  getUser.mockResolvedValue({ data: { user: { id: "verified-user-id", email: "bigar1234@gmail.com", email_confirmed_at: "2026-10-27" } } });
});

describe("privileged dashboard authorization", () => {
  it("routes staff authorization through an explicit capability when RBAC is active", async () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    await expect(requireAdmin("community.moderate")).resolves.toMatchObject({ role: "moderator" });
    expect(requireStaff).toHaveBeenCalledWith("community.moderate");
    expect(rpc).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it("requires a grant for the verified user's immutable ID", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    await expect(requireAdmin()).resolves.toEqual({ email: "bigar1234@gmail.com" });
    expect(rpc).toHaveBeenCalledWith("am_i_admin");
  });
  it("denies an allowlisted email without a database grant and fails closed on lookup errors", async () => {
    for (const result of [{ data: false, error: null }, { data: null, error: { message: "unavailable" } }]) {
      rpc.mockResolvedValue(result);
      await expect(requireAdmin()).rejects.toThrow("redirect:/admin/login?denied=1");
    }
  });
  it("denies anonymous and unconfirmed sessions before privileged access", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/login");
    getUser.mockResolvedValue({ data: { user: { id: "other-id", email: "bigar1234@gmail.com" } } });
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/login?denied=1");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("rejects a failed session verification even if user data is present", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "verified-user-id", email: "bigar1234@gmail.com", email_confirmed_at: "2026-10-27" } }, error: { message: "invalid token" } });
    await expect(requireAdmin()).rejects.toThrow("redirect:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
  });
});
