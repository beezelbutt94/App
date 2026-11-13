import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requireUser, getUserById, grant, from, eq, rpc } = vi.hoisted(() => ({
  requireUser: vi.fn(), getUserById: vi.fn(), grant: vi.fn(), from: vi.fn(), eq: vi.fn(), rpc: vi.fn(),
}));
vi.mock("../src/supabase.js", () => ({
  requireUser,
  db: () => ({ auth: { admin: { getUserById } }, from, rpc }),
  must: (result: { data: unknown; error: unknown }) => { if (result.error) throw new Error("database unavailable"); return result.data; },
}));
import { requireDashboardAdmin } from "../src/adminAuth.js";

const request = () => new Request("https://api.example.com/api/health?admin=dashboard");
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DASHBOARD_ADMIN_EMAILS", "bigar1234@gmail.com");
  requireUser.mockResolvedValue({ id: "verified-id", email: "stale@example.com", sessionId: "verified-session" });
  rpc.mockResolvedValue({data: true, error: null});
  getUserById.mockResolvedValue({ data: { user: { id: "verified-id", email: "bigar1234@gmail.com", email_confirmed_at: "2026-11-02" } }, error: null });
  grant.mockResolvedValue({ data: { user_id: "verified-id" }, error: null });
  eq.mockReturnValue({ maybeSingle: grant });
  from.mockReturnValue({ select: () => ({ eq }) });
});
afterEach(() => vi.unstubAllEnvs());

describe("staff RBAC rollout gate", () => {
  it("rejects a role without the required AAL2 MFA even if the email is an old admin", async () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    requireUser.mockResolvedValueOnce({ id: "verified-id", email: "owner@example.test", sessionId: "verified-session", aal: "aal1" });
    await expect(requireDashboardAdmin(request())).rejects.toMatchObject({ status: 403 });
  });
  it("denies missing markers and permissions in the new staff table", async () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    requireUser.mockResolvedValue({ id: "verified-id", email: "moderator@example.test", sessionId: "verified-session", aal: "aal2" });
    grant.mockResolvedValueOnce({ data: { role: "moderator", staff_marker: null, active: true, permissions: ["billing.read"] }, error: null });
    await expect(requireDashboardAdmin(request())).rejects.toMatchObject({ status: 403 });
    grant.mockResolvedValueOnce({ data: { role: "moderator", staff_marker: "KYM-STAFF-0123456789ABCDEF", active: true, permissions: ["dashboard.read"] }, error: null });
    await expect(requireDashboardAdmin(request(), "billing.read")).rejects.toMatchObject({ status: 403 });
  });
  it("rejects billing-only grants for a dashboard containing private support tickets", async () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    requireUser.mockResolvedValue({ id: "verified-id", email: "analyst@example.test", sessionId: "verified-session", aal: "aal2" });
    grant.mockResolvedValue({ data: {
      role: "analyst", staff_marker: "KYM-STAFF-0123456789ABCDEF", active: true,
      permissions: ["dashboard.read", "billing.read"],
    }, error: null });
    await expect(requireDashboardAdmin(request(), [
      "dashboard.read", "users.read", "tickets.manage",
      "billing.read", "scrapers.read", "prices.read",
    ])).rejects.toMatchObject({ status: 403 });
  });
  it("requires every scoped capability for access to the combined dashboard", async () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    requireUser.mockResolvedValue({ id: "verified-id", email: "administrator@example.test", sessionId: "verified-session", aal: "aal2" });
    const caps = ["dashboard.read", "users.read", "tickets.manage",
      "billing.read", "scrapers.read", "prices.read"] as const;
    grant.mockResolvedValue({ data: {
      role: "administrator", staff_marker: "KYM-STAFF-0123456789ABCDEF", active: true,
      permissions: [...caps],
    }, error: null });
    await expect(requireDashboardAdmin(request(), caps)).resolves.toBeUndefined();
    grant.mockResolvedValue({ data: {
      role: "administrator", staff_marker: "KYM-STAFF-0123456789ABCDEF", active: true,
      permissions: caps.filter(cap => cap !== "tickets.manage"),
    }, error: null });
    await expect(requireDashboardAdmin(request(), caps)).rejects.toMatchObject({ status: 403 });
  });
  it("accepts only an explicitly scoped and MFA-verified staff member", async () => {
    vi.stubEnv("STAFF_RBAC_ENABLED", "1");
    requireUser.mockResolvedValue({ id: "verified-id", email: "moderator@example.test", sessionId: "verified-session", aal: "aal2" });
    grant.mockResolvedValue({ data: { role: "moderator", staff_marker: "KYM-STAFF-0123456789ABCDEF", active: true, permissions: ["community.moderate"] }, error: null });
    await expect(requireDashboardAdmin(request(), "community.moderate")).resolves.toBeUndefined();
    await expect(requireDashboardAdmin(request(), "billing.grant")).rejects.toMatchObject({ status: 403 });
  });
});
describe("backend dashboard authorization boundary", () => {
  it("rejects a revoked session even while its previously issued JWT is valid", async () => {
    rpc.mockResolvedValue({data: false, error: null});
    await expect(requireDashboardAdmin(request())).rejects.toMatchObject({status: 403});
    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("board_dashboard_session_live", {p_user_id: "verified-id", p_session_id: "verified-session"});
  });
  it("uses the verified user ID and current confirmed account rather than a stale email claim", async () => {
    await expect(requireDashboardAdmin(request())).resolves.toBeUndefined();
    expect(getUserById).toHaveBeenCalledWith("verified-id");
    expect(from).toHaveBeenCalledWith("app_admins");
    expect(eq).toHaveBeenCalledWith("user_id", "verified-id");
  });
  it("denies a missing grant or grant lookup failure", async () => {
    grant.mockResolvedValue({ data: null, error: null });
    await expect(requireDashboardAdmin(request())).rejects.toMatchObject({ status: 403 });
    grant.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    await expect(requireDashboardAdmin(request())).rejects.toThrow("database unavailable");
  });
  it("rejects an unconfirmed or non-allowlisted current account before querying the grant", async () => {
    for (const user of [
      { email: "bigar1234@gmail.com", email_confirmed_at: null },
      { email: "ordinary@example.com", email_confirmed_at: "2026-11-02", user_metadata: { admin: true } },
    ]) {
      getUserById.mockResolvedValue({ data: { user }, error: null });
      await expect(requireDashboardAdmin(request())).rejects.toMatchObject({ status: 403 });
    }
    expect(from).not.toHaveBeenCalled();
  });
  it("denies a currently banned administrator even if its previously issued JWT is still valid", async () => {
    getUserById.mockResolvedValue({ data: { user: {
      id: "verified-id", email: "bigar1234@gmail.com", email_confirmed_at: "2026-11-02",
      banned_until: new Date(Date.now() + 3600_000).toISOString(),
    } }, error: null });
    await expect(requireDashboardAdmin(request())).rejects.toMatchObject({ status: 403 });
    expect(from).not.toHaveBeenCalled();
  });
  it("rejects an invalid session before using privileged account or database access", async () => {
    requireUser.mockRejectedValue({ status: 401 });
    await expect(requireDashboardAdmin(request())).rejects.toMatchObject({ status: 401 });
    expect(getUserById).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
  it("allows an explicitly granted administrator after its ban has expired", async () => {
    getUserById.mockResolvedValue({ data: { user: {
      id: "verified-id", email: "bigar1234@gmail.com", email_confirmed_at: "2026-11-02",
      banned_until: new Date(Date.now() - 3600_000).toISOString(),
    } }, error: null });
    await expect(requireDashboardAdmin(request())).resolves.toBeUndefined();
  });
});
