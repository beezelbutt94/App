import { beforeEach, describe, expect, it, vi } from "vitest";

const { claim } = vi.hoisted(() => ({ claim: vi.fn() }));
vi.mock("../src/planner/shareRewardApi.js", () => ({ claimMonthlyShareReward: claim }));
import { GET, POST } from "../api/health.js";

beforeEach(() => claim.mockReset().mockImplementation(async () => Response.json({ available: true })));

describe("share reward routing", () => {
  it.each(["/api/plan/share-reward", "/api/health?operation=share_reward"])("forwards the original request at %s", async path => {
    const request = new Request(`https://api.example.test${path}`, { method: "POST", headers: { Authorization: "Bearer test-session" } });
    expect(await (await POST(request)).json()).toEqual({ available: true });
    expect(claim).toHaveBeenCalledExactlyOnceWith(request);
  });
  it.each(["/api/plan/share-reward", "/api/health?operation=share_reward"])("never claims through GET at %s", async path => {
    expect((await GET(new Request(`https://api.example.test${path}`))).status).toBe(405);
    expect(claim).not.toHaveBeenCalled();
  });
});
