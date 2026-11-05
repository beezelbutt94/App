import { describe, expect, it } from "vitest";
import {
  menuStylePenalty, parseMenuStyle, parsePortionChoice, portionMultiplier,
} from "../src/domain/menuPersonalization.js";

const meal = {
  name: "Печени зеленчуци на скара", prepMinutes: 30, difficulty: "moderate" as const,
  steps: ["Загрейте скарата и изпечете зеленчуците."],
};

describe("user-controlled menu personalization", () => {
  it("fails safe for absent and unknown choices", () => {
    expect(parseMenuStyle(undefined)).toBe("balanced");
    expect(parseMenuStyle("unknown")).toBe("balanced");
    expect(parsePortionChoice("lots")).toBe("regular");
    expect(portionMultiplier("regular")).toBe(1);
  });
  it("adds a small, bounded amount without bypassing food safety or budget checks", () => {
    expect(parsePortionChoice("generous")).toBe("generous");
    expect(portionMultiplier("generous")).toBe(1.1);
  });
  it("prefers genuinely grilled dishes only when the user selects grill", () => {
    expect(menuStylePenalty("grill", meal)).toBeLessThan(menuStylePenalty("balanced", meal));
    expect(menuStylePenalty("grill", { ...meal, name: "Варени зеленчуци", steps: ["Сварете зеленчуците."] })).toBe(0);
    expect(menuStylePenalty("grill", { ...meal, name: "Grilled chicken", steps: ["Serve hot."] })).toBeLessThan(0);
  });
  it("simple style favors shorter novice recipes, without imposing a hard exclusion", () => {
    const simple = { name: "Бърза салата", prepMinutes: 12, difficulty: "novice" as const, steps: ["Нарежете."] };
    const complex = { name: "Бавна яхния", prepMinutes: 90, difficulty: "test_of_skill" as const, steps: ["Гответе."] };
    expect(menuStylePenalty("simple", simple)).toBeLessThan(menuStylePenalty("simple", complex));
    expect(menuStylePenalty("varied", simple)).toBe(0);
  });
});
