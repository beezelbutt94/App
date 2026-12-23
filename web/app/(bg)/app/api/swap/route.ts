import { ALLERGY_HOLD_CODE, allergyHoldMessage } from "@/lib/allergyHold";
import { apiBaseUrl } from "@/lib/config";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
// The two reasons the website offers. The service also knows an older third one that only the published app sends.
const REASONS = ["too_difficult", "dislike_taste"];
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });
const MESSAGES: Record<string, string> = {
  [ALLERGY_HOLD_CODE]: allergyHoldMessage,
  swap_limit: "Достигнат е лимитът на смени за това меню.",
  rate_limited: "Достигнат е дневният лимит на смени. Опитай утре.",
  swap_in_progress: "Вече се сменя друго ястие от това меню. Изчакай да завърши и опитай отново.",
  recipe_not_found: "Рецептата не е в твоята книга.",
  menu_not_ready: "Менюто още не е готово.",
  onboarding_incomplete: "Първо попълни настройките на домакинството.",
  no_such_meal: "Това ястие вече не е в менюто. Обнови страницата.",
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
    const response = await fetch(`${apiBaseUrl()}/api/menus/swap`, {
      method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ menu_id: raw.menu_id, day, meal_index: mealIndex, reason: raw.reason, source: book ? "book" : "generated",
        ...(book ? { draft_id: raw.draft_id } : {}) }),
      signal: AbortSignal.timeout(110000), cache: "no-store",
    });
    const body = await response.json().catch(() => null) as { error?: { code?: string; details?: { problems?: unknown } }; recipe?: { name?: string }; swaps_left?: number } | null;
    if (response.ok) return reply({ name: body?.recipe?.name ?? "", swaps_left: body?.swaps_left ?? null });
    const code = body?.error?.code ?? "";
    if (code === "swap_failed") {
      const problems = Array.isArray(body?.error?.details?.problems) ? (body!.error!.details!.problems as unknown[]).filter((p): p is string => typeof p === "string").slice(0, 3) : [];
      return reply({ error: book ? "Тази рецепта не може да замени ястието (алергени, режим на хранене или свежест на продуктите)." :
        "Няма подходящо ястие за тази смяна при твоите ограничения.", problems }, 422);
    }
    return reply({ error: MESSAGES[code] ?? "Смяната не може да се направи в момента. Опитай отново." }, response.status >= 500 ? 503 : response.status);
  } catch { return reply({ error: "Няма връзка с услугата. Обнови страницата, преди да опиташ отново." }, 503); }
}
