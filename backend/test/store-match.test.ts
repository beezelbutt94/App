import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("../src/supabase.js", () => ({
  requireUser: mocks.requireUser,
  db: () => ({ rpc: mocks.rpc }),
}));

vi.mock("../src/observability.js", () => ({ reportError: vi.fn() }));

import { GET, POST } from "../api/health.js";
import { HttpError } from "../src/http.js";

function request(body: unknown, path = "/api/stores/match"): Request {
  return new Request("https://api.koshiyam.app" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe.each(["/api/stores/match", "/api/health?operation=store_match", "/api/health?operation=store-match"])("POST %s", (path) => {
  const route = (body: unknown) => request(body, path);
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "test-user", email: null });
  });

  it("rejects GET rather than returning public health", async () => {
    const response = await GET(new Request("https://api.koshiyam.app" + path));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests without querying the database", async () => {
    mocks.requireUser.mockRejectedValue(new HttpError(401, "unauthenticated", "Sign in first"));
    const response = await POST(route({ latitude: 42.7, longitude: 23.3 }));
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid coordinates before querying the database", async () => {
    const response = await POST(route({ latitude: 91, longitude: 23.3 }));
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns the closest store from the RPC", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ store_id: "store-1", internal_store_id: "ext-1", store_name: "Market", distance_m: 180 }],
      error: null,
    });
    const response = await POST(route({ latitude: 42.7, longitude: 23.3 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ store_id: "store-1", name: "Market", distance_m: 180 });
    expect(mocks.rpc).toHaveBeenCalledWith("match_nearest_store", { p_lat: 42.7, p_lng: 23.3 });
  });

  it("returns 404 when there is no nearby store", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    const response = await POST(route({ latitude: 42.7, longitude: 23.3 }));
    expect(response.status).toBe(404);
  });

  it("does not expose database error details to clients", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "private database details" } });
    const response = await POST(route({ latitude: 42.7, longitude: 23.3 }));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("private database details");
  });
});
