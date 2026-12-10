import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ admin: vi.fn(), db: vi.fn() }));
vi.mock("../src/adminAuth.js", () => ({ requireDashboardAdmin: m.admin }));
vi.mock("../src/supabase.js", () => ({ db: m.db }));
import { adminAction } from "../src/adminApi.js";
import { HttpError } from "../src/http.js";

const request = () => new Request("https://example.test", {
  method: "POST",
  body: JSON.stringify({ action: "grant_role", user_id: "fd432211-12ab-4fcd-aafe-5cc1122343aa", days: 1, role: "family_pack" }),
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("refuses a delegated account before any grant", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("FAMILY_PACK_PILOT", "enabled");
  m.admin.mockRejectedValue(new HttpError(403, "admin_required", "Forbidden"));
  expect((await adminAction(request())).status).toBe(403);
  expect(m.db).not.toHaveBeenCalled();
});
it.each([["production","enabled"], ["preview",""]])("refuses founder grants in %s with flag %s", async (env, flag) => {
  vi.stubEnv("VERCEL_ENV", env);
  vi.stubEnv("FAMILY_PACK_PILOT", flag);
  m.admin.mockResolvedValue({ id: "founder" });
  expect((await adminAction(request())).status).toBe(404);
  expect(m.db).not.toHaveBeenCalled();
});
