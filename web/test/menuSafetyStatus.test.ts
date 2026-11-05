import { describe, expect, it } from "vitest";
import { menuStatusLabel, menuRiskMessage } from "../lib/menuSafetyStatus";

describe("visible saved-menu safety status", () => {
  it("does not label an unverified ready plan as simply ready", () => {
    expect(menuStatusLabel({ status: "ready", safety_check_passed: false, price_data_stale: false }))
      .toContain("безопасност");
    expect(menuStatusLabel({ status: "ready", safety_check_passed: false, price_data_stale: true }))
      .not.toBe("Готово");
  });
  it("flags stale store prices separately from allergen status", () => {
    expect(menuStatusLabel({ status: "ready", safety_check_passed: true, price_data_stale: true }))
      .toContain("цени");
    expect(menuRiskMessage({ status: "ready", safety_check_passed: true, price_data_stale: true }))
      .not.toContain("безопасност");
  });
  it("keeps the successful label only for ready plans without risk flags", () => {
    const ready = { status: "ready" as const, safety_check_passed: true, price_data_stale: false };
    expect(menuStatusLabel(ready)).toBe("Готово");
    expect(menuRiskMessage(ready)).toBeNull();
  });
  it("does not mislabel generating or failed plans as safety-ready", () => {
    expect(menuStatusLabel({ status: "generating", safety_check_passed: false, price_data_stale: true }))
      .toBe("Генерира се");
    expect(menuStatusLabel({ status: "failed", safety_check_passed: true, price_data_stale: false }))
      .toBe("Грешка");
  });
});
