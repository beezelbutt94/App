/** Deterministic parsing of user-pasted Bulgarian recipes.
 * Does not invent ingredients, portions, timings or allergen clearance.
 * Pasted text is private user content; no external AI service is called.
 */
export interface ParsedRecipeText {
  title: string;
  ingredients: string;
  instructions: string;
  warnings: string[];
}
const stripBullet = (line: string) => line.replace(/^\s*(?:[-•*]|\d{1,2}[.)])\s*/, "").trim();
const section = (line: string): "ingredients"|"instructions"|null => {
  if (/^(?:необходими\s+)?продукти(?:\s+за\s+\d+\s+порции)?\s*:?$/iu.test(line)||
      /^съставки\s*:?$/iu.test(line)) return "ingredients";
  if (/^(?:начин\s+на\s+)?приготвяне\s*:?$/iu.test(line)||
      /^(?:инструкции|стъпки)\s*:?$/iu.test(line)) return "instructions";
  return null;
};
export function parsePastedRecipeText(input: string): ParsedRecipeText | null {
  if (input.length > 20000 || !input.trim()) return null;
  const lines = input.replace(/\r\n?/g, "\n").split("\n").map(x=>x.trim()).filter(Boolean);
  if (!lines.length || lines.length > 250) return null;
  const result: ParsedRecipeText = {title:"", ingredients:"", instructions:"", warnings:[]};
  let current: "ingredients"|"instructions"|null=null;
  const parts={ingredients:[] as string[], instructions:[] as string[]};
  for (const raw of lines) {
    const found=section(raw);
    if(found){current=found;continue;}
    if (!current && !result.title) {
      // Only explicit title prefix or first short plain line.
      const match=raw.match(/^(?:рецепта|име|заглавие)\s*:\s*(.+)$/iu);
      const candidate=match?.[1] ?? raw;
      if(candidate.length>=2&&candidate.length<=240) result.title=candidate;
      else result.warnings.push("Заглавието трябва да се провери ръчно.");
    } else if(current) {
      const v=stripBullet(raw);
      if(v)parts[current].push(v);
    } else {
      result.warnings.push("Неясен текст извън разделите „Продукти“ и „Приготвяне“.");
    }
  }
  result.ingredients=parts.ingredients.join("\n").slice(0,12000);
  result.instructions=parts.instructions.join("\n").slice(0,12000);
  if (!result.ingredients)result.warnings.push("Не са намерени съставки.");
  if (!result.instructions)result.warnings.push("Не са намерени стъпки.");
  return result;
}
