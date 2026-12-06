import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../lib/config", () => ({ WEB_MODE: "public" }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => { throw new Error("Public previews must not refresh a session"); },
}));

import { proxy } from "../proxy";

const request = (path: string, method = "GET") => new NextRequest("https://preview.vercel.app" + path, {
  method, headers: { host: "preview.vercel.app" },
});

describe("unconfigured preview", () => {
  it.each(["/app", "/app/api/generate", "/app/api/pair", "/en/app", "/admin"])("blocks %s before authentication", async path => {
    const response = await proxy(request(path));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("serves the public landing page and denies writes", async () => {
    expect((await proxy(request("/"))).status).toBe(200);
    expect((await proxy(request("/", "POST"))).status).toBe(503);
    expect((await proxy(request("/blog%5C"))).status).toBe(404);
  });
});
