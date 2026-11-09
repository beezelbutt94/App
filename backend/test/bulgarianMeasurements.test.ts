import { describe, expect, it } from "vitest";
import { convertBulgarianMeasure, type VerifiedMeasurement } from "../src/domain/bulgarianMeasurements.js";

const tub: VerifiedMeasurement = {
  ingredientId: "yogurt", localUnit: "кофичка", productCode: "lidl-yogurt-400g",
  quantityPerUnit: 0.4, baseUnit: "kg", validFrom: "2026-11-01",
  validUntil: null, verifiedAt: "2026-11-02T12:00:00Z",
  sourceUrl: "https://www.lidl.bg/yogurt",
};

describe("verified Bulgarian measurement matrix", () => {
  it("converts a specifically verified 400 g yogurt tub, not generic 'кофичка'", () => {
    expect(convertBulgarianMeasure("yogurt","кофичка",2,"lidl-yogurt-400g","2026-11-05",[tub]))
      .toMatchObject({quantity:0.8,baseUnit:"kg"});
    expect(convertBulgarianMeasure("yogurt","кофичка",1,null,"2026-11-05",[tub])).toBeNull();
    expect(convertBulgarianMeasure("yogurt","кофичка",1,"another-yogurt","2026-11-05",[tub])).toBeNull();
  });
  it("rejects unverified, expired and ambiguous pack sizes", () => {
    expect(convertBulgarianMeasure("yogurt","кофичка",1,"lidl-yogurt-400g","2026-10-31",[tub])).toBeNull();
    const expired={...tub,validUntil:"2026-11-03"};
    expect(convertBulgarianMeasure("yogurt","кофичка",1,tub.productCode,"2026-11-05",[expired])).toBeNull();
    expect(convertBulgarianMeasure("yogurt","кофичка",1,tub.productCode,"2026-11-05",[tub,{...tub,quantityPerUnit:0.5}])).toBeNull();
  });
  it("never guesses a weight for a bunch or block", () => {
    expect(convertBulgarianMeasure("parsley","връзка",1,"parsley-brand","2026-11-05",[])).toBeNull();
    expect(convertBulgarianMeasure("sirene","буца",1,null,"2026-11-05",[])).toBeNull();
  });
  it("rejects impossible counts", () => {
    expect(convertBulgarianMeasure("yogurt","кофичка",-1,tub.productCode,"2026-11-05",[tub])).toBeNull();
    expect(convertBulgarianMeasure("yogurt","кофичка",Infinity,tub.productCode,"2026-11-05",[tub])).toBeNull();
  });
});
