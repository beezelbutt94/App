import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyBoardBridge } from "../src/board/bridge.js";
import { cartQuantityProblems, scrapsProblems, shortLifeIngredients } from "../src/board/guards.js";
import { exclusionReason } from "../src/domain/safety.js";
import { searchFoodTrends } from "../src/board/tinyfish.js";
import { redactContext, redactSecrets } from "../src/security/redact.js";
import { BOARD_PROMPTS } from "../src/ai/boardPrompts.js";
import { catalog } from "./catalog.js";
import { prefs } from "./fixtures.js";
import type { PlanDraft, Recipe } from "../src/domain/types.js";

afterEach(() => vi.unstubAllEnvs());
const key = "local-test-bridge-".repeat(3);
const nonce = "11111111-2222-4333-8444-555555555555";
const now = 1793740000000;
function signed(body = "", token = "Bearer admin-jwt") {
  const path = "/api/health?admin=board";
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const method = body ? "POST" : "GET";
  return new Request(`https://api.koshiyam.app${path}`, {method,
    ...(body ? {body} : {}), headers: {authorization: token, "x-board-time": String(now), "x-board-nonce": nonce,
      "x-board-signature": createHmac("sha256", key).update([method, path, now, nonce, hash(token), hash(body)].join("\n")).digest("hex")}});
}

describe("administrator server channel", () => {
  it("accepts a fresh signature bound to JWT, body, method and path", () => {
    vi.stubEnv("BOARD_BRIDGE_SECRET", key);
    const req = signed('{"action":"draft_trend"}');
    expect(verifyBoardBridge(req, '{"action":"draft_trend"}', now)).toBe(nonce);
    expect(() => verifyBoardBridge(req, '{"action":"review_draft"}', now)).toThrow("server channel");
    const moved = new Request("https://api.koshiyam.app/api/health?admin=dashboard", req);
    expect(() => verifyBoardBridge(moved, '{"action":"draft_trend"}', now)).toThrow("server channel");
    const changedUser = signed(); changedUser.headers.set("authorization", "Bearer different-jwt");
    expect(() => verifyBoardBridge(changedUser, "", now)).toThrow("server channel");
  });
  it("denies mobile JWT-only calls, stale requests and missing configuration", () => {
    vi.stubEnv("BOARD_BRIDGE_SECRET", key);
    expect(() => verifyBoardBridge(new Request("https://api.koshiyam.app/api/health?admin=board",
      {headers: {authorization: "Bearer admin-jwt"}}), "", now)).toThrow("server channel");
    expect(() => verifyBoardBridge(signed(), "", now + 60_001)).toThrow("server channel");
    vi.stubEnv("BOARD_BRIDGE_SECRET", "");
    expect(() => verifyBoardBridge(signed(), "", now)).toThrow("not configured");
  });
});

const rice: Recipe = {id: "r", name: "Rice", mealType: "dinner", ingredients: [
  {ingredientId: "rice", quantityPerPortion: 100, unit: "g"}], steps: ["Boil."], prepMinutes: 20,
  kcalPerPortion: 360, difficulty: "novice", cuisine: "international"};
describe("strict diets, short-life routing and scraps", () => {
  it("excludes high-starch sources from strict low-carb while preserving absolute allergies", () => {
    const c = catalog();
    for (const id of ["rice", "potatoes", "bread_wholegrain", "sugar"])
      expect(exclusionReason(c.get(id)!, prefs({diet: "low_carb"}))).toBe("diet:low_carb");
    expect(exclusionReason(c.get("eggs")!, prefs({diet: "keto", allergies: ["eggs"]}))).toBe("allergen:eggs");
  });
  it("does not turn promotion validity into food shelf life or mutate shared catalogue references", () => {
    const c = catalog(); const before = c.get("bread_white")!.shelfLifeDays;
    expect(shortLifeIngredients(c).get("bread_white")!.shelfLifeDays).toBeLessThanOrEqual(2);
    expect(c.get("bread_white")!.shelfLifeDays).toBe(before);
    expect(shortLifeIngredients(c).get("rice")!.shelfLifeDays).toBe(c.get("rice")!.shelfLifeDays);
  });
  it("allows a cart-only alternative with sufficient packs, and rejects new ingredients or excess quantities", () => {
    const p: PlanDraft = {recipes: [rice], days: [{day: 0, meals: [{mealType: "dinner", recipeId: "r"}]}], notes: []};
    expect(scrapsProblems(rice, new Set(["rice"]))).toEqual([]);
    expect(scrapsProblems(rice, new Set(["eggs"]))).toHaveLength(1);
    expect(cartQuantityProblems(p, catalog(), prefs({adults: 2}), new Map([["0:rice", 0.2]]), new Set())).toEqual([]);
    expect(cartQuantityProblems(p, catalog(), prefs({adults: 2}), new Map([["0:rice", 0.1]]), new Set())).toHaveLength(1);
  });
});

describe("untrusted web content and secret minimization", () => {
  it("uses TinyFish only, sends no profile, and filters hostile/non-platform source URLs", async () => {
    vi.stubEnv("TINYFISH_API_KEY", "test-key");
    const fetcher = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({results: [
      {url: "https://www.youtube.com/watch?v=recipe", title: "Recipe"},
      {url: "https://evil.example/?token=steal"}, {url: "http://youtube.com/unsafe"},
      {url: "https://youtube.com@evil.example/"}]})));
    expect(await searchFoodTrends(fetcher)).toEqual([{url: "https://www.youtube.com/watch?v=recipe", title: "Recipe"}]);
    expect(String(fetcher.mock.calls[0]![0])).toContain("api.search.tinyfish.ai");
  });
  it("redacts credentials in errors and nested contexts without breaking object structure", () => {
    expect(redactSecrets("db postgresql://person:password@db.example/postgres Bearer private-token"))
      .toBe("db postgresql://[REDACTED] Bearer [REDACTED]");
    expect(redactContext({api_key: "sensitive", info: ["password=secret", {ok: 3}]}))
      .toEqual({api_key: "[REDACTED]", info: ["password=[REDACTED]", {ok: 3}]});
  });
  it("keeps all six expert contracts explicit and denies tool or permission authority", () => {
    expect(Object.keys(BOARD_PROMPTS)).toHaveLength(6);
    for (const prompt of Object.values(BOARD_PROMPTS)) expect(prompt).toContain("UNTRUSTED DATA");
    expect(BOARD_PROMPTS.cmo).toContain("ADMIN DASHBOARD ONLY");
    expect(BOARD_PROMPTS.ceo).toContain("ADMIN DASHBOARD ONLY");
    expect(BOARD_PROMPTS.chef).toContain("SCRAPS MODE");
  });
});
