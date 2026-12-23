import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/supabase", () => ({
  sessionClient: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "t" } }, error: null }) } }),
}));
const { ADMIN_API_TIMEOUT_MS, adminApi } = await import("../lib/dashboard");

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("founder dashboard calls to the API", () => {
  it("give up after a bounded time instead of hanging the admin page", async () => {
    let init: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, options: RequestInit) => {
      init = options;
      return new Promise<Response>((_resolve, reject) => {
        options.signal?.addEventListener("abort", () => reject(options.signal!.reason));
      });
    }));
    vi.useFakeTimers();
    const call = adminApi("/api/health?admin=1");
    const outcome = expect(call).rejects.toThrow(/did not answer in time/);
    await vi.advanceTimersByTimeAsync(ADMIN_API_TIMEOUT_MS);
    await outcome;
    expect(init?.redirect).toBe("error");
  });

  it("explain an unavailable backend without leaking the response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>stack trace</html>", { status: 503 })));
    await expect(adminApi("/api/health?admin=1")).rejects.toThrow("Dashboard backend is unavailable (HTTP 503).");
  });
});
