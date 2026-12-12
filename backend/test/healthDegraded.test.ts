import { describe, expect, it, vi } from "vitest";

const reportError = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../src/supabase.js", () => ({
  db: () => { throw new Error("database unreachable"); },
  must: <T>(r: { data: T }) => r.data,
  requireUser: async () => { throw new Error("not used"); },
}));
vi.mock("../src/observability.js", () => ({ reportError }));

import { GET } from "../api/health.js";

describe("public health when the database is unreachable", () => {
  it("answers a structured 503 and records the failure instead of crashing the function", async () => {
    const result = await GET(new Request("https://api.example.test/api/health"));
    expect(result.status).toBe(503);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.json()).toMatchObject({ ok: false, error: { code: "unavailable" } });
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), { route: "/api/health" });
  });
});
