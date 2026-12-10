import { qaApiFetch } from "@/lib/qaApiFetch";
import { displayedUserConflict, accountChanged } from "@/lib/displayedUser";
import { API_BASE_URL } from "@/lib/config";
import { productLabelsPending } from "@/lib/retailLabelMessage";
import { noStore, sameOrigin, userApi } from "@/lib/userApi";

const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const reply = (body: unknown, status: number) => Response.json(body, { status, headers: noStore });
const messages: Record<number, string> = {
  401: "Сесията е изтекла. Влез отново.",
  402: "Първото безплатно меню е използвано.",
  409: "Провери предпочитанията или изчакай текущото генериране.",
  422: "Няма подходящо меню за избрания бюджет, магазини и ограничения. Провери бюджета и магазините.",
  429: "Достигнат е лимитът. Опитай по-късно.",
};

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Невалиден източник." }, 403);
  const { db, user } = await userApi();
  if (!user) return reply({ error: "Влез отново." }, 401);
  const conflict = displayedUserConflict(request, user.id);
  if (conflict) return conflict;
  const { data: { session } } = await db.auth.getSession();
  if (!session) return reply({ error: "Влез отново." }, 401);

  const attempt = request.headers.get("x-menu-request");
  const shared = request.headers.get("x-menu-shared");
  if ((attempt !== null && !uuidV4.test(attempt)) || (shared !== null && shared !== "yes")) {
    return reply({ error: "Невалидна заявка." }, 400);
  }
  const headers: Record<string, string> = {
    "x-koshiyam-user": user.id,
    Authorization: `Bearer ${session.access_token}`,
    "Content-Type": "application/json",
  };
  if (attempt) headers["x-menu-request"] = attempt;
  if (shared === "yes") headers["x-menu-shared"] = shared;

  try {
    const response = await qaApiFetch(`${API_BASE_URL}/api/plan/generate`, {
      method: "POST", redirect: "error", headers, body: "{}",
      signal: AbortSignal.timeout(20000), cache: "no-store",
    });
    const body = await response.json();
    if (response.status === 202 && typeof body?.menu_id === "string") {
      return reply({ menu_id: body.menu_id, status: "generating" }, 202);
    }
    const code = body?.error?.code;
    if (code === "account_changed") return reply({ error: accountChanged, code }, 409);
    if (code === "unverified_product_labels") return reply({ error: productLabelsPending, code }, 409);
    if (response.status === 402 && code === "share_reward_available") {
      return reply({ error: "Сподели КоШиЯм за още едно меню този месец.", code }, 402);
    }
    if (response.status === 402 && code === "allowance_exhausted") {
      return reply({ error: "Използвани са наличните менюта за този месец.", code }, 402);
    }
    const error = code === "household_member"
      ? "Менютата се създават от организатора на твоето домакинство."
      : messages[response.status] ?? "Менюто не може да се създаде в момента. Опитай отново.";
    return reply({ error }, response.ok ? 502 : response.status);
  } catch {
    return reply({ error: "Няма връзка с услугата. Провери историята преди повторен опит." }, 503);
  }
}
