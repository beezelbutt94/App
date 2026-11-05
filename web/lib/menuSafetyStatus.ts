export type SavedMenuStatus = "generating" | "ready" | "failed" | "archived";

export type SavedMenuRisk = {
  status: SavedMenuStatus;
  safety_check_passed: boolean | null;
  price_data_stale: boolean | null;
};

/** "Ready" is a technical generation state, not proof that the menu is safe to use. */
export function menuStatusLabel(menu: SavedMenuRisk): string {
  if (menu.status === "generating") return "Генерира се";
  if (menu.status === "failed") return "Грешка";
  if (menu.status === "archived") return "Архив";
  if (menu.safety_check_passed !== true) return "За проверка — безопасност";
  if (menu.price_data_stale !== false) return "За проверка — цени";
  return "Готово";
}

export function menuRiskMessage(menu: SavedMenuRisk): string | null {
  if (menu.status !== "ready") return null;
  const unsafe = menu.safety_check_passed !== true;
  const uncertainPrices = menu.price_data_stale !== false;
  if (unsafe && uncertainPrices)
    return "Безопасността за алергени не е потвърдена и цените може да са остарели или ориентировъчни. Провери всички етикети и цени преди покупка или готвене.";
  if (unsafe)
    return "Безопасността за алергени не е потвърдена. Провери съставките и етикетите преди готвене.";
  if (uncertainPrices)
    return "Цените са ориентировъчни или остарели. Провери текущите цени в магазина преди покупка.";
  return null;
}
