import { rejectedIdentity } from "./retailIdentity";

// Rules detect some mismatches. Passing them never certifies a pack or its allergens.
export const reviewSource = "identity_review";
export const purchaseWarning = "Не купувай и не използвай този продукт за рецептата. Не можем да потвърдим, че е подходящата храна.";
export const basketWarning = "Провери отбелязаните продукти спрямо рецептите. Не ги купувай по този списък. Те са изключени от сумите. Създай нов списък, ако ти е нужен файл за изтегляне.";

type SavedPurchase = {
  ingredient_id: unknown;
  product_id: unknown;
  display_name: unknown;
  price_source: string;
};

export function needsPurchaseReview(item: SavedPurchase): boolean {
  // A baseline has an ingredient name instead of a retail pack. Still reject
  // mismatched names or known IDs, including a baseline relabelled as purée.
  const baseline = item.price_source === "baseline" && item.product_id == null;
  if (!baseline && (typeof item.product_id !== "string" || !item.product_id.trim())) return true;
  let name = item.display_name;
  if (baseline && item.ingredient_id === "dry_beans" && typeof name === "string" &&
      /^зрял боб(?: \(ориентировъчна цена\))?$/iu.test(name.trim())) name = "Сух боб";
  return rejectedIdentity(item.ingredient_id, name, item.product_id);
}

/** Read-only projection. Retain every line, original label and purchased state.
 * Rejected amounts must never enter estimates, totals or promotional savings.
 * The offline document requires a fresh screen marker even for older encrypted lists.
 */
export function screenPurchases<T extends SavedPurchase>(rows: readonly T[]) {
  return rows.map(item => needsPurchaseReview(item)
    ? { ...item, identity_screen: "review", price_source: reviewSource, cost_eur: 0, regular_cost_eur: 0, is_promo: false }
    : { ...item, identity_screen: "v1" });
}
