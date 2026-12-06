import { savedBasketTotal, priceCoverage } from "@/lib/groceryPriceCoverage";
import { backendHeaders } from "@/lib/backendHeaders";
import { API_BASE_URL } from "@/lib/config";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const REASONS = ["too_difficult", "too_expensive", "dislike_taste"];
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });
const MESSAGES: Record<string, string> = {
  subscription_required: "Безплатното меню има 3 смени. С абонамент получаваш повече.",
  swap_limit: "Достигнат е лимитът на смени за това меню.",
  rate_limited: "Достигнат е дневният лимит на смени. Опитай утре.",
  recipe_not_found: "Рецептата не е в твоята книга.",
  menu_not_ready: "Менюто още не е готово.",
  not_found: "Менюто не е намерено. Само създателят на менюто може да сменя ястия.",
};

/** Replace one meal: a newly picked dish, or a recipe from the user's book. The API runs every check. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Невалиден източник." }, 403);
  const { db, user } = await userApi();
  if (!user) return reply({ error: "Влез отново." }, 401);
  let raw: Record<string, unknown>;
  try { raw = await limitedJson(request) as Record<string, unknown>; } catch { return reply({ error: "Невалидна заявка." }, 400); }
  const day = Number(raw.day), mealIndex = Number(raw.meal_index);
  const book = raw.source === "book";
  if (typeof raw.menu_id !== "string" || !uuid.test(raw.menu_id) || !Number.isInteger(day) || day < 0 || day > 30 ||
      !Number.isInteger(mealIndex) || mealIndex < 0 || mealIndex > 4 || !REASONS.includes(String(raw.reason)) ||
      (book && (typeof raw.draft_id !== "string" || !uuid.test(raw.draft_id)))) return reply({ error: "Невалидна заявка." }, 400);
  const { data: { session } } = await db.auth.getSession();
  if (!session) return reply({ error: "Влез отново." }, 401);
  try {
    const response = await fetch(`${API_BASE_URL}/api/menus/swap`, {
      method: "POST", headers: await backendHeaders(API_BASE_URL, session.access_token, true),
      body: JSON.stringify({ menu_id: raw.menu_id, day, meal_index: mealIndex, reason: raw.reason, source: book ? "book" : "generated",
        ...(book ? { draft_id: raw.draft_id } : {}) }),
      signal: AbortSignal.timeout(110000), cache: "no-store", redirect: "error",
    });
    const body = await response.json().catch(() => null) as { error?: { code?: string; details?: { problems?: unknown } }; recipe?: { name?: string }; swaps_left?: number; total_cost_eur?: number } | null;
    if (response.ok) {

      // The API saved the swap. A failed receipt read must never turn that success into a retry.
      let total: number | null = null, estimated = false;
      try {
        const {data: lines, error} = await db.from("grocery_items").select("cost_eur,price_source")
          .eq("menu_id", raw.menu_id).limit(501);
        if (!error && lines) {
          total = savedBasketTotal(body?.total_cost_eur, lines, lines.length > 500);
          estimated = priceCoverage(lines).estimatedCount > 0;
        }
      } catch { /* Missing price coverage leaves the receipt amount unknown. */ }
      return reply({name: body?.recipe?.name, swaps_left: body?.swaps_left, total_cost_eur: total, estimated});
    }
    const code = body?.error?.code ?? "";
    if (code === "swap_failed") {
      const problems = Array.isArray(body?.error?.details?.problems) ? (body!.error!.details!.problems as unknown[]).filter((p): p is string => typeof p === "string").slice(0, 3) : [];
      return reply({ error: book ? "Тази рецепта не може да замени ястието (алергени, режим, бюджет, наличност в магазините или свежест)." :
        "Няма подходящо ястие за тази смяна при твоите ограничения и бюджет.", problems }, 422);
    }
    return reply({ error: MESSAGES[code] ?? "Смяната не може да се направи в момента. Опитай отново." }, response.status >= 500 ? 503 : response.status);
  } catch { return reply({ error: "Няма връзка с услугата. Обнови страницата, преди да опиташ отново." }, 503); }
}
