import { beforeEach, expect, it, vi } from "vitest";
import { flushChecks } from "../lib/shoppingClient";

const db = vi.hoisted(() => ({ pendingChecks: vi.fn(), settleChecks: vi.fn() }));
vi.mock("../lib/offlineDb", () => db);

beforeEach(() => {
  vi.clearAllMocks();
  db.pendingChecks.mockImplementation(async (userId: string) => [
    { id: "one", userId, menuId: "menu", at: 1, checked: true },
    { id: "two", userId, menuId: "menu", at: 2, checked: false },
  ]);
});

it("settles only acknowledged edits and keeps a concurrent account separate", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ updated: ["two"] }))
    .mockResolvedValueOnce(Response.json({ updated: ["two"] }));
  const [a, b] = await Promise.all([flushChecks("a", request), flushChecks("b", request)]);
  expect(request).toHaveBeenCalledTimes(2);
  expect(a).toEqual({ sent: 1, left: 1, signedOut: false });
  expect(b).toEqual(a);
  for (const userId of ["a", "b"]) {
    expect(db.settleChecks).toHaveBeenCalledWith([expect.objectContaining({ id: "two", userId })]);
  }
});

it("retains queued ticks after a rejected request", async () => {
  const result = await flushChecks("a", async () => new Response(null, { status: 409 }));
  expect(result.left).toBe(2);
  expect(db.settleChecks).not.toHaveBeenCalled();
});
