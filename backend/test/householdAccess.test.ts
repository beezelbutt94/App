import { beforeEach, describe, expect, it, vi } from "vitest";

let reply: { data: unknown; error: { code?: string; message: string } | null };
const calls: Array<[string, string, string]> = [];

vi.mock("../src/supabase.js", () => ({
  db: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (column: string, value: string) => {
          calls.push([table, column, value]);
          return { maybeSingle: async () => reply };
        },
      }),
    }),
  }),
}));

const { householdOwnerOf } = await import("../src/householdAccess.js");

describe("householdOwnerOf", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("returns the owner of the household a member joined", async () => {
    reply = { data: { owner_id: "owner-1" }, error: null };
    expect(await householdOwnerOf("member-1")).toBe("owner-1");
    expect(calls).toEqual([["household_members", "member_id", "member-1"]]);
  });

  it("is null for someone who plans for themselves", async () => {
    reply = { data: null, error: null };
    expect(await householdOwnerOf("solo")).toBeNull();
  });

  it("treats a database without the household migration as no household", async () => {
    reply = { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
    expect(await householdOwnerOf("anyone")).toBeNull();
  });

  it("does not hide other database errors", async () => {
    reply = { data: null, error: { code: "57014", message: "statement timeout" } };
    await expect(householdOwnerOf("anyone")).rejects.toThrow(/statement timeout/);
  });
});
