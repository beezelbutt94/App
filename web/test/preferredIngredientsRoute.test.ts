import { beforeEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  saved: null as Record<string, unknown> | null,
  previous: ["old free-text choice"],
  store: "11111111-1111-4111-8111-111111111111",
}));
vi.mock("@/lib/userApi", async (original) => {
  const real = await original<typeof import("../lib/userApi")>();
  return { ...real, userApi: async () => ({ user: { id: "own" }, db: {
    from(table: string) {
      if (table === "allergens") return { select: async () => ({ data: [], error: null }) };
      if (table === "stores") return { select: () => ({ in: () => ({ eq: async () => ({ data: [{ id: data.store }], error: null }) }) }) };
      if (table === "ingredients") return { select: () => ({ in: async (_field: string, ids: string[]) => ({
        data: ids.filter((id) => id === "mushrooms").map((id) => ({ id })), error: null,
      }) }) };
      if (table !== "preferences") throw Error(table);
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { updated_at: "revision", diet: "omnivore", preferred_ingredients: data.previous }, error: null }) }) }),
        update(row: Record<string, unknown>) {
          data.saved = row;
          const filters = { eq: () => filters, select: () => ({ maybeSingle: async () => ({ data: {updated_at: "next"}, error: null }) }) };
          return filters;
        },
      };
    },
  } }) };
});
import { POST } from "../app/(bg)/app/api/preferences/route";

const request = (extra: object) => new Request("https://koshiyam.app/app/api/preferences", {
  method: "POST", headers: { "x-koshiyam-user":"own", origin: "https://koshiyam.app", "content-type": "application/json" },
  body: JSON.stringify({ diet: "omnivore", budget_eur: 60, timeframe_days: 3, household_adults: 1, household_children: 0,
    children_ages: [], allergies: [], preferred_store_ids: [data.store], excluded_ingredients: [], meals_per_day: 3,
    expected_updated_at: "revision", ...extra }),
});
describe("saving a household's favorite ingredients", () => {
  beforeEach(() => { data.saved = null; });
  it("preserves old choices and verifies new choices against the current catalog", async () => {
    const ids = [...data.previous, "mushrooms"];
    expect((await POST(request({ preferred_ingredients: ids }))).status).toBe(200);
    expect(data.saved).toMatchObject({ preferred_ingredients: ids });
  });
  it("refuses a new unknown ID before writing a profile", async () => {
    expect((await POST(request({ preferred_ingredients: ["retired_id"] }))).status).toBe(400);
    expect(data.saved).toBeNull();
  });
  it("refuses invalid new IDs and stale cross-device edits", async () => {
    expect((await POST(request({ preferred_ingredients: ["mushrooms)"] }))).status).toBe(400);
    expect((await POST(request({ expected_updated_at: "stale", preferred_ingredients: [] }))).status).toBe(409);
    expect(data.saved).toBeNull();
  });
  it("distinguishes an older client's omitted field from explicitly clearing favorites", async () => {
    expect((await POST(request({}))).status).toBe(200);
    expect(data.saved).not.toHaveProperty("preferred_ingredients");
    expect((await POST(request({ preferred_ingredients: [] }))).status).toBe(200);
    expect(data.saved).toMatchObject({ preferred_ingredients: [] });
  });
});
