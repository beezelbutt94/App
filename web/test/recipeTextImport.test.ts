import { describe, expect, it } from "vitest";
import { parsePastedRecipeText } from "../lib/recipeTextImport";

describe("private recipe pasted text converter",()=>{
  it("separates Bulgarian ingredients and instructions without invented quantities",()=>{
    const r=parsePastedRecipeText("Боб чорба\nПродукти:\n- 400 г боб\n- 1 глава лук\nПриготвяне:\n1. Накисни боба.\n2. Свари с лука.");
    expect(r?.title).toBe("Боб чорба");
    expect(r?.ingredients).toBe("400 г боб\n1 глава лук");
    expect(r?.instructions).toBe("Накисни боба.\nСвари с лука.");
    expect(r?.warnings).toEqual([]);
  });
  it("does not treat arbitrary text as safely parsed ingredients",()=>{
    const r=parsePastedRecipeText("Таратор\nСипи вода и кисело мляко.");
    expect(r?.ingredients).toBe("");
    expect(r?.warnings).toContain("Не са намерени съставки.");
  });
  it("rejects huge inputs and preserves tofu as a valid ingredient",()=>{
    expect(parsePastedRecipeText("x".repeat(20001))).toBeNull();
    const r=parsePastedRecipeText("Салата\nСъставки:\n100 г тофу\nИнструкции:\nНарежи тофуто.");
    expect(r?.ingredients).toContain("тофу");
  });
});
