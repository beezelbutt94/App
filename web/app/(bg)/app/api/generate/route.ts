import { ALLERGY_HOLD_CODE, allergyHoldMessage } from "@/lib/allergyHold";
import { noStore, sameOrigin, userApi } from "@/lib/userApi";
import { apiBaseUrl } from "@/lib/config";

const reply = (body: unknown, status: number) => Response.json(body, { status, headers: noStore });

/** What the household is told for each refusal the service can give before a menu is started. */
const BY_CODE: Record<string, string> = {
  [ALLERGY_HOLD_CODE]: allergyHoldMessage,
  household_member: "Менютата се създават от организатора на твоето домакинство.",
  onboarding_incomplete: "Първо попълни настройките на домакинството.",
  already_generating: "Вече се подготвя меню. Изчакай да завърши, преди да поискаш ново.",
  no_recipes: "При тези ограничения остават твърде малко продукти за меню. Намали изключените продукти или смени режима на хранене.",
  rate_limited: "Достигнат е дневният лимит на менюта. Опитай утре.",
};
const BY_STATUS: Record<number, string> = {
  401: "Сесията е изтекла. Влез отново.",
  409: "Провери настройките на домакинството или изчакай текущото генериране.",
  429: "Достигнат е лимитът. Опитай по-късно.",
};

/** Start a menu for the signed-in household. The service checks the session, the household role and the limits. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Невалиден източник." }, 403);
  const { db, user } = await userApi();
  if (!user) return reply({ error: "Влез отново." }, 401);
  const { data: { session } } = await db.auth.getSession();
  if (!session) return reply({ error: "Влез отново." }, 401);
  try {
    const response = await fetch(`${apiBaseUrl()}/api/plan/generate`, {
      method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: "{}", signal: AbortSignal.timeout(20000), cache: "no-store",
    });
    const body = await response.json().catch(() => null) as { menu_id?: unknown; error?: { code?: unknown } } | null;
    if (response.status === 202 && typeof body?.menu_id === "string") return reply({ menu_id: body.menu_id, status: "generating" }, 202);
    const code = typeof body?.error?.code === "string" ? body.error.code : "";
    const error = BY_CODE[code] ?? BY_STATUS[response.status] ?? "Менюто не може да се създаде в момента. Опитай отново.";
    return reply({ error }, response.ok ? 502 : response.status);
  } catch { return reply({ error: "Няма връзка с услугата. Провери историята преди повторен опит." }, 503); }
}
