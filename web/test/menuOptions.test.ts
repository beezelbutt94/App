import { describe, expect, it } from "vitest";
import { parseMenuOptions } from "../lib/menuOptions";

const submitted = (style: string, portion: string) => {
  const form = new FormData();
  form.set("menu_style", style);
  form.set("portion_choice", portion);
  return form;
};

describe("meal customization form", () => {
  it("accepts the user's exact allowed choices", () => {
    expect(parseMenuOptions(submitted("varied", "generous")))
      .toEqual({ menu_style: "varied", portion_choice: "generous" });
    expect(parseMenuOptions(submitted("grill", "regular")))
      .toEqual({ menu_style: "grill", portion_choice: "regular" });
  });

  it("rejects invalid styles and empty values rather than saving a fallback", () => {
    expect(parseMenuOptions(submitted("sushi_only", "generous"))).toBeNull();
    expect(parseMenuOptions(submitted("", "regular"))).toBeNull();
    expect(parseMenuOptions(submitted("simple", "huge"))).toBeNull();
  });
});
