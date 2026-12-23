import { beforeEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  saved: null as Record<string, unknown> | null,
  inserted: null as Record<string, unknown> | null,
  previous: ["old free-text choice"],
  exists: true,
}));
vi.mock("@/lib/userApi", async (original) => {
  const real = await original<typeof import("../lib/userApi")>();
  return { ...real, userApi: async () => ({ user: { id: "own" }, db: {
    from(table: string) {
      if (table === "allergens") return { select: async () => ({ data: [], error: null }) };
      if (table === "ingredients") return { select: () => ({ in: async (_field: string, ids: string[]) => ({
        data: ids.filter((id) => id === "mushrooms").map((id) => ({ id })), error: null,
      }) }) };
      if (table !== "preferences") throw Error(table);
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: data.exists ? { updated_at: "revision", diet: "omnivore", preferred_ingredients: data.previous } : null, error: null }) }) }),
        insert(row: Record<string, unknown>) {
          data.inserted = row;
          return { select: () => ({ single: async () => ({ data: { updated_at: "first" }, error: null }) }) };
        },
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
  method: "POST", headers: { origin: "https://koshiyam.app", "content-type": "application/json" },
  body: JSON.stringify({ diet: "omnivore", timeframe_days: 3, household_adults: 1, household_children: 0,
    children_ages: [], allergies: [], excluded_ingredients: [], meals_per_day: 3,
    expected_updated_at: "revision", ...extra }),
});
describe("saving a household's favorite ingredients", () => {
  beforeEach(() => { data.saved = null; data.inserted = null; data.exists = true; });
  it("preserves old choices and verifies new choices against the current catalog", async () => {
    const ids = [...data.previous, "mushrooms"];
    expect((await POST(request({ preferred_ingredients: ids }))).status).toBe(200);
    expect(data.saved).toMatchObject({ preferred_ingredients: ids });
  });
  it("refuses a new unknown ID before writing a profile", async () => {
    expect((await POST(request({ preferred_ingredients: ["retired_id"] }))).status).toBe(400);
    expect(data.saved).toBeNull();
  });
  it("distinguishes an older client's omitted field from explicitly clearing favorites", async () => {
    expect((await POST(request({}))).status).toBe(200);
    expect(data.saved).not.toHaveProperty("preferred_ingredients");
    expect((await POST(request({ preferred_ingredients: [] }))).status).toBe(200);
    expect(data.saved).toMatchObject({ preferred_ingredients: [] });
  });
});

describe("saving a household's settings without a budget or shops", () => {
  beforeEach(() => { data.saved = null; data.inserted = null; data.exists = true; });
  it("never touches the budget, the shops or the products at home of an existing household", async () => {
    // The published Android app still reads those columns; a client that still sends them changes nothing.
    expect((await POST(request({ budget_eur: 5, preferred_store_ids: ["11111111-1111-4111-8111-111111111111"], pantry: ["rice"] }))).status).toBe(200);
    for (const column of ["budget_eur", "preferred_store_ids", "pantry", "user_id"]) expect(data.saved).not.toHaveProperty(column);
    expect(data.inserted).toBeNull();
  });
  it("gives a first save the one value the required budget column needs, and no shops", async () => {
    data.exists = false;
    const response = await POST(request({ expected_updated_at: undefined }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ saved: true, updated_at: "first" });
    expect(data.inserted).toMatchObject({ user_id: "own", budget_eur: 60, diet: "omnivore", timeframe_days: 3 });
    for (const column of ["preferred_store_ids", "pantry"]) expect(data.inserted).not.toHaveProperty(column);
    expect(data.saved).toBeNull();
  });
});
