import { expect, it } from "vitest";
import { priceSignals } from "../src/priceSignals.js";

const fresh = { billa: true, cba: true, fantastico: true, kaufland: true, kome: true,
  lidl: true, metro: true, minimart: true, patsoni: true, tmarket: true };
it("requires all configured feeds for a positive chain freshness signal", () => {
  expect(priceSignals(fresh).fresh).toBe(true);
  expect(priceSignals({ ...fresh, kome: undefined })).toMatchObject({ missing: ["kome"], fresh: false });
  expect(priceSignals({}).fresh).toBe(false);
});
it("keeps a failed check out of the stale feed retry list", () => {
  expect(priceSignals({ ...fresh, kaufland: false, metro: false }, ["metro"]))
    .toEqual({ missing: ["metro"], stale: ["kaufland"], fresh: false });
});
