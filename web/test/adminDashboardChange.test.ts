import { beforeEach, describe, expect, it, vi } from "vitest";

const { revalidatePath, redirect } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  // Like the real one, redirect never returns: it throws to leave the action.
  redirect: vi.fn((to: string) => { throw new Error(`redirect:${to}`); }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));
import { dashboardChange } from "../lib/dashboardChange";

beforeEach(() => vi.clearAllMocks());

describe("a change made from the admin dashboard", () => {
  it("comes back as a notice, not an error page, when the API refuses it or does not answer", async () => {
    await expect(dashboardChange(async () => { throw new Error("API 502"); })).rejects.toThrow("redirect:/admin?notice=error");
    expect(revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("clears the notice an earlier failure left in the address once a change works", async () => {
    const change = vi.fn(async () => undefined);
    await expect(dashboardChange(change)).rejects.toThrow("redirect:/admin");
    expect(change).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith("/admin");
    expect(revalidatePath).toHaveBeenCalledWith("/admin");
  });
});
