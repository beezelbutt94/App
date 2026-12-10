import { qaApiFetch } from "@/lib/qaApiFetch";
import { displayedUserConflict, accountChanged } from "@/lib/displayedUser";
import { productLabelsPending } from "@/lib/retailLabelMessage";
import { API_BASE_URL } from "@/lib/config";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const REASONS = ["too_difficult", "too_expensive", "dislike_taste"];
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });
const MESSAGES: Record<string, string> = {
  account_changed: accountChanged,
  unverified_product_labels: productLabelsPending,
  swap_client_outdated: "Обнови приложението, за да смениш ястието.",
  swap_retry_unavailable: "За тази версия повторната заявка е недостъпна. Обнови менюто и провери ястието.",
  swap_conflict: "Менюто, списъкът или предпочитанията са променени. Обнови страницата и провери текущото ястие.",
  swap_unavailable: "Няма потвърждение за смяната. Обнови менюто и го провери, преди да опиташ отново.",
  invalid_product_identity: "Продукт не съответства на съставката. Прегледай списъка за покупки.",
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
  const conflict = displayedUserConflict(request, user.id);
  if (conflict) return conflict;
  let raw: Record<string, unknown>;
  try { raw = await limitedJson(request) as Record<string, unknown>; } catch { return reply({ error: "Невалидна заявка." }, 400); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return reply({ error: "Невалидна заявка." }, 400);
  const retry = request.method === "PUT";
  const identified = retry || raw.request_id !== undefined || raw.expected_recipe_id !== undefined;
  if (identified && (typeof raw.request_id !== "string" || !uuid.test(raw.request_id) ||
      typeof raw.expected_recipe_id !== "string" || !raw.expected_recipe_id || raw.expected_recipe_id.length > 250)) {
    return reply({ error: MESSAGES.swap_client_outdated }, 400);
  }
  const day = Number(raw.day), mealIndex = Number(raw.meal_index);
  const book = raw.source === "book";
  if (typeof raw.menu_id !== "string" || !uuid.test(raw.menu_id) || !Number.isInteger(day) || day < 0 || day > 30 ||
      !Number.isInteger(mealIndex) || mealIndex < 0 || mealIndex > 4 || !REASONS.includes(String(raw.reason)) ||
      (book && (typeof raw.draft_id !== "string" || !uuid.test(raw.draft_id)))) return reply({ error: "Невалидна заявка." }, 400);
  const { data: { session } } = await db.auth.getSession();
  if (!session) return reply({ error: "Влез отново." }, 401);
  try {
    const response = await qaApiFetch(`${API_BASE_URL}/api/menus/swap`, {
      method: retry ? "PUT" : "POST", redirect: "error", headers: { "x-koshiyam-user": user.id, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ menu_id: raw.menu_id, day, meal_index: mealIndex, reason: raw.reason, source: book ? "book" : "generated",
        ...(identified ? { request_id: raw.request_id, expected_recipe_id: raw.expected_recipe_id } : {}),
        ...(book ? { draft_id: raw.draft_id } : {}) }),
      signal: AbortSignal.timeout(110000), cache: "no-store",
    });
    const body = await response.json().catch(() => null) as { replayed?: boolean; menu_id?: string; request_id?: string; error?: { code?: string; details?: { problems?: unknown } }; recipe?: { name?: string }; swaps_left?: number } | null;
    if (response.ok) {
      if (body?.replayed === true) {
        return identified && body.menu_id === raw.menu_id && body.request_id === raw.request_id
          ? reply({ replayed: true }) : reply({ error: MESSAGES.swap_unavailable }, 503);
      }
      if (typeof body?.recipe?.name !== "string" || !body.recipe.name.trim() ||
          typeof body.swaps_left !== "number" || !Number.isInteger(body.swaps_left) || body.swaps_left < 0) {
        return reply({ error: MESSAGES.swap_unavailable }, 503);
      }
      return reply({ name: body.recipe.name, swaps_left: body.swaps_left });
    }
    const code = body?.error?.code ?? "";
    if (code === "swap_failed") {
      const problems = Array.isArray(body?.error?.details?.problems) ? (body!.error!.details!.problems as unknown[]).filter((p): p is string => typeof p === "string").slice(0, 3) : [];
      return reply({ error: book ? "Тази рецепта не може да замени ястието (алергени, режим, бюджет, наличност в магазините или свежест)." :
        "Няма подходящо ястие за тази смяна при твоите ограничения и бюджет.", problems }, 422);
    }
    return reply({ error: Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : MESSAGES.swap_unavailable }, response.status >= 500 ? 503 : response.status);
  } catch { return reply({ error: "Няма връзка с услугата. Обнови страницата, преди да опиташ отново." }, 503); }
}

export const PUT = POST;
