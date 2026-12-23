import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { ALLERGY_HOLD_ACTIVE, allergyHoldNotice, heldBack } from "../lib/allergyHold";
import { HelpPage } from "../components/HelpPage";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("telling a household about the allergy hold before it asks for a menu", () => {
  it("is on exactly while the service refuses households with allergies", () => {
    const service = read("../../backend/src/planner/allergyHold.ts");
    const serves = /export const SERVES_ALLERGY_HOUSEHOLDS: boolean = (true|false);/.exec(service)?.[1];
    expect(serves).toBeDefined();
    expect(ALLERGY_HOLD_ACTIVE).toBe(serves === "false");
  });

  it("applies to any declared allergy and to the gluten-free diet, as the service's rule does", () => {
    expect(heldBack({ allergies: [], diet: "omnivore" })).toBe(false);
    expect(heldBack({ allergies: [], diet: "vegetarian" })).toBe(false);
    expect(heldBack({ allergies: ["milk"], diet: "omnivore" })).toBe(ALLERGY_HOLD_ACTIVE);
    expect(heldBack({ allergies: [], diet: "gluten_free" })).toBe(ALLERGY_HOLD_ACTIVE);
    // The service's rule, so that a change there is noticed here: any allergy, and gluten for a gluten-free table.
    expect(read("../../backend/src/planner/allergyHold.ts")).toContain("effectiveAllergies(prefs).length > 0");
    expect(read("../../backend/src/domain/safety.ts")).toContain('if (glutenFreeGroup || householdDiets(prefs).includes("gluten_free")) set.add("gluten");');
  });

  it("says plainly that there is no menu for now, without promising a date or asking anyone to drop a restriction", () => {
    expect(allergyHoldNotice).toContain("алергии");
    expect(allergyHoldNotice).toContain("безглутеново");
    expect(allergyHoldNotice).toContain("засега няма да получиш меню");
    expect(allergyHoldNotice).not.toMatch(/скоро|премахн|изключ|абонамент|плат/i);
  });

  it("is shown in the setup form as soon as the settings mean no menu", () => {
    const form = read("../components/Onboarding.tsx");
    expect(form).toContain('{heldBack(values) && <p role="status" className="alert">{allergyHoldNotice}</p>}');
  });

  it("is answered on the help page in both languages, in the allergy topic", () => {
    const bg = renderToStaticMarkup(createElement(HelpPage, { lang: "bg" }));
    const en = renderToStaticMarkup(createElement(HelpPage, { lang: "en" }));
    expect(bg.includes("Правите ли менюта при алергии или безглутеново хранене?")).toBe(ALLERGY_HOLD_ACTIVE);
    expect(en.includes("Do you make menus for households with allergies or a gluten-free diet?")).toBe(ALLERGY_HOLD_ACTIVE);
    if (ALLERGY_HOLD_ACTIVE) {
      expect(bg).toContain("все още не получава меню");
      expect(en).toContain("does not get a menu");
    }
  });
});
