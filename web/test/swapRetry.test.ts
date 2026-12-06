import { beforeEach, afterEach, expect, it, vi } from "vitest";
const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/config", () => ({ API_BASE_URL: "https://qa.invalid" }));
vi.mock("@/lib/supabase", () => ({ sessionClient: async () => ({ auth: {
  getUser: async () => ({ data: { user: {id:"owner"} } }),
  getSession: async () => ({ data: { session: {access_token:"session-proof"} } }),
} }) }));
import { POST, PUT } from "../app/(bg)/app/api/swap/route";

const ids = { menu_id: "44444444-4444-4444-8444-444444444444", request_id: "55555555-5555-4555-8555-555555555555" };
const intent = { ...ids, expected_recipe_id: "dish-7", day: 2, meal_index: 1, reason: "dislike_taste", source: "generated" };
function req(method: string, body: object = intent, origin = "https://example.test") {
  return new Request("https://example.test/app/api/swap", { method, body: JSON.stringify(body), headers: {origin, "x-koshiyam-user":"owner"} });
}

beforeEach(() => { fetcher.mockReset(); vi.stubGlobal("fetch", fetcher); });
afterEach(() => vi.unstubAllGlobals());

it("forwards the same request and requires acknowledgement of this particular menu and command", async () => {
  fetcher.mockRejectedValueOnce(new Error("timeout"));
  expect((await POST(req("POST"))).status).toBe(503);
  fetcher.mockResolvedValueOnce(Response.json({replayed:true, ...ids, recipe:{name:"stale"}}));
  expect(await (await PUT(req("PUT"))).json()).toEqual({replayed:true});
  expect(fetcher.mock.calls.map(c => c[1].headers["x-koshiyam-user"])).toEqual(["owner","owner"]);
  expect(fetcher.mock.calls.map(c => c[1].method)).toEqual(["POST","PUT"]);
  expect(fetcher.mock.calls.map(c => JSON.parse(c[1].body))).toEqual([intent,intent]);
  fetcher.mockResolvedValueOnce(Response.json({replayed:true, ...ids, request_id:ids.menu_id}));
  expect((await PUT(req("PUT"))).status).toBe(503);
});
it("rejects cross-origin, missing and malformed retry IDs before contacting the API", async () => {
  expect((await PUT(req("PUT", intent, "https://other.test"))).status).toBe(403);
  for (const patch of [{request_id:undefined},{request_id:"bad"},{expected_recipe_id:""}]) {
    expect((await PUT(req("PUT", {...intent,...patch}))).status).toBe(400);
  }
  expect(fetcher).not.toHaveBeenCalled();
});
