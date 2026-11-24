import { describe, expect, it } from "vitest";
import { sofiaRewardMonth } from "../src/planner/shareReward.js";
import { GET, POST } from "../api/health.js";
import { readFileSync } from "node:fs";
import { claimMonthlyShareReward } from "../src/planner/shareRewardApi.js";

describe("monthly share reward", () => {
  it("requires a user session before touching claims", async () => {
    const response = await claimMonthlyShareReward(new Request("https://api.example.test/api/plan/share-reward", { method: "POST" }));
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("unauthenticated");
  });
  it.each(["/api/plan/share-reward", "/api/health?operation=share_reward"])("preserves authenticated POST dispatch at %s", async path => {
    const response = await POST(new Request(`https://api.example.test${path}`, { method: "POST" }));
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("unauthenticated");
  });
  it.each(["/api/plan/share-reward", "/api/health?operation=share_reward"])("rejects GET without performing a claim at %s", async path => {
    const response = await GET(new Request(`https://api.example.test${path}`));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
  it("keeps the public share path through the existing function", () => {
    const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
    expect(config.rewrites).toContainEqual({ source: "/api/plan/share-reward", destination: "/api/health?operation=share_reward" });
  });
  it("rolls over at midnight in Sofia in winter", () => {
    expect(sofiaRewardMonth(new Date("2026-12-31T21:59:59Z"))).toBe("2026-12-01");
    expect(sofiaRewardMonth(new Date("2026-12-31T22:00:00Z"))).toBe("2027-01-01");
  });
  it("uses the summer offset when daylight saving is in effect", () => {
    expect(sofiaRewardMonth(new Date("2026-06-30T20:59:59Z"))).toBe("2026-06-01");
    expect(sofiaRewardMonth(new Date("2026-06-30T21:00:00Z"))).toBe("2026-07-01");
  });
});
