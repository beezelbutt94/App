import { describe, expect, it } from "vitest";
import { basketValueLabel, savingsValueLabel, basketPriceNotice } from "../lib/pricePresentation";

describe("Menu price provenance disclosure", () => {
  it("never calls a modelled basket a verified checkout total", () => {
    expect(basketValueLabel(false)).toBe("Изчислена стойност на кошницата");
    expect(basketValueLabel(true).toLowerCase()).toContain("ориентировъчна");
  });
  it("avoids claiming real savings when prices are uncertain", () => {
    expect(savingsValueLabel(true).toLowerCase()).toContain("ориентировъчна");
    expect(savingsValueLabel(false)).toContain("Изчислена");
  });
  it("labels recorded catalogue data as distinct from live prices", () => {
    expect(basketPriceNotice(false)).toContain("не е касова бележка");
    expect(basketPriceNotice(true)).toContain("непотвърдени");
  });
});
