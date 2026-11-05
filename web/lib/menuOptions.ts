/** Validated form choices; never trust the option value supplied by the browser. */
export const MENU_STYLE_OPTIONS = [
  { value: "balanced", label: "Балансирано", description: "Всекидневна кухня с умерено разнообразие" },
  { value: "varied", label: "Максимално разнообразие", description: "По-малко повторения през седмицата" },
  { value: "simple", label: "Семпло и бързо", description: "Предпочитай лесни рецепти с кратка подготовка" },
  { value: "grill", label: "Предимно скара", description: "Дай предимство на подходящи рецепти на скара" },
] as const;
export const PORTION_OPTIONS = [
  { value: "regular", label: "Обичайни порции" },
  { value: "generous", label: "Малко повече храна (+10%)" },
] as const;
export type MenuOptions = {
  menu_style: typeof MENU_STYLE_OPTIONS[number]["value"];
  portion_choice: typeof PORTION_OPTIONS[number]["value"];
};
export function parseMenuOptions(form: FormData): MenuOptions | null {
  const style = form.get("menu_style");
  const portion = form.get("portion_choice");
  if (typeof style !== "string" || typeof portion !== "string") return null;
  if (!MENU_STYLE_OPTIONS.some(o => o.value === style) ||
      !PORTION_OPTIONS.some(o => o.value === portion)) return null;
  return { menu_style: style as MenuOptions["menu_style"], portion_choice: portion as MenuOptions["portion_choice"] };
}
