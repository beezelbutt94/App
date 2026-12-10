import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../app/(bg)/app/api/stores/route";

const db = vi.hoisted(() => ({
  rpc: vi.fn(), getUser: vi.fn(), range: vi.fn(),
  from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  ilike: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
}));
vi.mock("@/lib/supabase", () => ({
  sessionClient: async () => ({ ...db, auth: { getUser: db.getUser } }),
}));

const origin = "https://preview.example.org";
const endpoint = origin + "/app/api/stores";
const post = (point: unknown, site = origin) => POST(new Request(endpoint, {
  method: "POST", headers: { origin: site, "content-type": "application/json" },
  body: JSON.stringify(point),
}));

describe("private nearby-store lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.getUser.mockResolvedValue({ data: { user: { id: "test" } } });
  });
  it("sends a rounded point to the database and does not cache, persist or echo it", async () => {
    const local = { id: "near", distance_km: 1.5 };
    db.rpc.mockResolvedValue({ data: [local, { distance_km: null }, { distance_km: 25.1 }] });
    const response = await post({ lat: 43.20223, lng: 27.91588 });
    expect(db.rpc).toHaveBeenCalledWith("nearest_stores", { p_lat: 43.2, p_lng: 27.92, p_limit: 30 });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ stores: [local] });
  });
  it("paginates stores, even when several have the same name", async () => {
    const rows = Array.from({length: 61}, (_, id) => ({ id, name: "Store" }));
    db.range.mockResolvedValueOnce({ data: rows }).mockResolvedValueOnce({ data: rows.slice(-1) });
    const first = await GET(new Request(endpoint + "?city=Sofia"));
    expect(await first.json()).toEqual({ stores: rows.slice(0, 60), nextPage: 1 });
    expect(db.order).toHaveBeenCalledWith("id");
    expect(db.range).toHaveBeenLastCalledWith(0, 60);
    const second = await GET(new Request(endpoint + "?city=Sofia&page=1"));
    expect(await second.json()).toEqual({ stores: rows.slice(-1), nextPage: null });
    expect(db.range).toHaveBeenLastCalledWith(60, 120);
    expect((await GET(new Request(endpoint + "?city=Sofia&page=-1"))).status).toBe(400);
  });
  it("requires a session and same origin", async () => {
    expect((await post({ lat: 43, lng: 27 }, "https://other.example.org")).status).toBe(403);
    db.getUser.mockResolvedValue({ data: { user: null } });
    expect((await post({ lat: 43, lng: 27 })).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects invalid, oversized and legacy lookup URLs without a database call", async () => {
    for (const bad of [null, {lat:43}, {lat:"43", lng:27}, {lat:91, lng:27}, {lat:43, lng:181}, "x".repeat(9000)]) {
      expect((await post(bad)).status).toBe(400);
    }
    expect((await GET(new Request(endpoint + "?lat=43&lng=27"))).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
