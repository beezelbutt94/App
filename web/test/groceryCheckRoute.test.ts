import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  calls: [] as { table: string; values: unknown; ids: string[] }[],
  missing: new Set<string>(),
  fail: false,
  mismatch: "",
}));
vi.mock("@/lib/userApi", async (original) => {
  const real = await original<typeof import("../lib/userApi")>();
  return {
    ...real,
    userApi: async () => ({
      user: state.user,
      db: { from: (table: string) => ({
        select: () => ({ in: async (_column: string, ids: string[]) => ({
          data: ids.map(id => ({ id, ingredient_id: "carrots", product_id: id, price_source: "scraper",
            display_name: id === state.mismatch ? "Пюре морков и сьомга" : "Моркови" })),
          error: null,
        }) }),
        update: (values: unknown) => ({ in: (_column: string, ids: string[]) => ({
        select: async () => {
          state.calls.push({ table, values, ids });
          return state.fail ? { data: null, error: { message: "down" } }
            : { data: ids.filter((id) => !state.missing.has(id)).map((id) => ({ id })), error: null };
        },
      }) }) }) },
    }),
  };
});
import { POST } from "../app/(bg)/app/api/grocery-check/route";

const A = "00000000-0000-4000-8000-000000000001", B = "00000000-0000-4000-8000-000000000002", C = "00000000-0000-4000-8000-000000000003";
const request = (body: unknown, origin = "https://koshiyam.app") => new Request("https://koshiyam.app/app/api/grocery-check", {
  method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
});

describe("POST /app/api/grocery-check", () => {
  beforeEach(() => { state.user = { id: "u1" }; state.calls = []; state.missing = new Set(); state.fail = false; state.mismatch = ""; });

  it("refuses another origin before touching the session", async () => {
    const res = await POST(request({ expectedUser: "u1", changes: [{ id: A, checked: true }] }, "https://evil.example"));
    expect(res.status).toBe(403);
    expect(state.calls).toHaveLength(0);
  });
  it("requires a signed-in session", async () => {
    state.user = null;
    expect((await POST(request({ expectedUser: "u1", changes: [{ id: A, checked: true }] }))).status).toBe(401);
    expect(state.calls).toHaveLength(0);
  });
  it("rejects malformed batches without a database call", async () => {
    expect((await POST(request({ expectedUser: "u1", changes: [{ id: "nope", checked: true }] }))).status).toBe(400);
    expect((await POST(request({expectedUser:"u1"}))).status).toBe(400);
    expect(state.calls).toHaveLength(0);
  });
  it("applies a mixed batch in at most two writes that change nothing but `checked`", async () => {
    const res = await POST(request({ expectedUser: "u1", changes: [{ id: A, checked: true }, { id: B, checked: false }, { id: C, checked: true }] }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(state.calls).toEqual([
      { table: "grocery_items", values: { checked: true }, ids: [A, C] },
      { table: "grocery_items", values: { checked: false }, ids: [B] },
    ]);
    expect((await res.json()).updated.sort()).toEqual([A, B, C]);
  });
  it("reports only the rows row level security let it change", async () => {
    state.missing.add(B);
    const res = await POST(request({ expectedUser: "u1", changes: [{ id: A, checked: true }, { id: B, checked: true }] }));
    expect((await res.json()).updated).toEqual([A]);
  });
  it("prevents a stale offline client from marking a mismatch without losing the rest of a batch", async () => {
    state.mismatch = A;
    const res = await POST(request({ expectedUser: "u1", changes: [{ id: A, checked: true }, { id: B, checked: true }] }));
    expect((await res.json()).updated).toEqual([B]);
    expect(state.calls[0]!.ids).toEqual([B]);
  });
  it("answers 503 so the client keeps the ticks queued when the database is unavailable", async () => {
    state.fail = true;
    expect((await POST(request({ expectedUser: "u1", changes: [{ id: A, checked: true }] }))).status).toBe(503);
  });
});

it("refuses an old account's outbox even when household sharing permits the row", async () => {
  state.user={id:"other"}; state.calls=[];
  expect((await POST(request({expectedUser:"u1",changes:[{id:A,checked:true}]}))).status).toBe(409);
  expect(state.calls).toEqual([]);
});

it("refuses a legacy client that omitted its account identity", async () => {
  state.user={id:"other"}; state.calls=[];
  expect((await POST(request({changes:[{id:A,checked:true}]}))).status).toBe(409);
  expect(state.calls).toEqual([]);
});
