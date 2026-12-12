import { describe, expect, it } from "vitest";
import { GET, POST } from "../api/health.js";

describe("admin API sharing health entrypoint", () => {
  it.each(["GET", "POST"])("denies unauthenticated board %s requests", async (method) => {
    const request = new Request("https://api.example.test/api/health?admin=board", {
      method,
      ...(method === "POST" ? { headers: { "content-type": "application/json" }, body: "{}" } : {}),
    });
    const result = await (method === "GET" ? GET(request) : POST(request));
    expect(result.status).toBe(401);
    expect((await result.json()).error.code).toBe("unauthenticated");
  });

  it("denies unauthenticated reads without exposing dashboard data", async () => {
    const result = await GET(new Request("https://api.example.test/api/health?admin=dashboard"));
    expect(result.status).toBe(401);
    expect((await result.json()).error.code).toBe("unauthenticated");
  });

  it("denies unauthenticated admin actions", async () => {
    const result = await POST(new Request("https://api.example.test/api/health?admin=action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "resolve_errors", fingerprint: "some-error" }),
    }));
    expect(result.status).toBe(401);
    expect((await result.json()).error.code).toBe("unauthenticated");
  });
});

