/**
 * Why a household with a declared allergy, or a gluten-free diet, is not given a menu yet.
 *
 * The service decides (backend/src/planner/allergyHold.ts) and answers with this code and this explanation; the
 * website shows the same words, in Bulgarian, whatever language the household's settings carry. A test keeps the
 * two copies identical.
 */
export const ALLERGY_HOLD_CODE = "unverified_product_labels";

export const allergyHoldMessage = "Все още не съставяме менюта за домакинства с посочени алергии или безглутеново хранене: нямаме проверени данни за етикетите и за възможни следи от алергени в продуктите. Запазете ограниченията си. Този отказ не използва меню или смяна.";

/**
 * Whether the hold is on. The service decides (SERVES_ALLERGY_HOUSEHOLDS in backend/src/planner/allergyHold.ts);
 * this copy lets the site say so before a household has filled in its settings. A test keeps the two in step.
 */
export const ALLERGY_HOLD_ACTIVE: boolean = true;

/** Shown where a household declares an allergy or picks the gluten-free diet, while the hold is on. */
export const allergyHoldNotice = "В момента не съставяме менюта за домакинства с посочени алергии или с безглутеново хранене: нямаме проверени данни за етикетите и за възможни следи от алергени в продуктите. Можеш да запазиш настройките си, но засега няма да получиш меню.";

/**
 * Whether these settings put a household under the hold: any declared allergy, or the gluten-free diet. This is the
 * service's rule for what the setup form can hold. The service also counts a gluten-free group inside a mixed
 * household, which only the Android app can set; such a household is told when it asks for a menu.
 */
export function heldBack(settings: { allergies: readonly string[]; diet: string }): boolean {
  return ALLERGY_HOLD_ACTIVE && (settings.allergies.length > 0 || settings.diet === "gluten_free");
}
