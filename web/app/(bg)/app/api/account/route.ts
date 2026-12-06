import { qaApiFetch } from "@/lib/qaApiFetch";
import { API_BASE_URL } from "@/lib/config";
import { DISPLAYED_ACCOUNT_HEADER, cancellationOutcome, unconfirmedAction, parseAccountAction, safeStripeUrl, type AccountAction } from "@/lib/billingPlans";
import { limitedJson, noStore, sameOrigin } from "@/lib/userApi";

import { sessionClient } from "@/lib/supabase";

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

function upstream(action: AccountAction): { path: string; body: Record<string, unknown> } {
  switch (action.action) {
    case "checkout": return { path: "/api/billing/checkout", body: { plan: action.plan, locale: "bg", immediate_start_consent: true, client: "web" } };
    case "cancel": return { path: "/api/billing/cancel", body: {} };
    case "portal": return { path: "/api/billing/portal?client=web", body: {} };
    case "delete": return { path: "/api/account/delete", body: {} };
  }
}

const MESSAGES: Record<string, string> = {
  billing_not_configured: "Плащанията все още не са активирани. Опитай по-късно.",
  billing_unavailable: "Плащанията временно не са достъпни. Опитай по-късно.",
  already_subscribed: "Вече имаш активен абонамент. Промени го от „Управление на плащанията“.",
  no_subscription: "Нямаш активен абонамент.",
  unauthenticated: "Сесията е изтекла. Влез отново.",
};

/**
 * Subscribe, cancel, open the billing portal or delete the account. The website only forwards the signed-in user's
 * own session to the API, which owns Stripe and the service role; nothing privileged happens here.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Невалиден източник." }, 403);
  const db = await sessionClient();
  const { data: { session }, error } = await db.auth.getSession();
  if (error || !session?.access_token) return reply({ error: "Влез отново." }, 401);
  // Verify the exact token forwarded below. A tab showing account A must not act
  // for account B after another tab changes the browser's session cookie.
  const auth = await db.auth.getUser(session.access_token);
  if (auth.error || !auth.data.user) return reply({ error: "Влез отново." }, 401);
  if (request.headers.get(DISPLAYED_ACCOUNT_HEADER) !== auth.data.user.id)
    return reply({ error: "Профилът е променен. Обнови страницата и провери с кой профил си влязъл." }, 409);
  let action: AccountAction;
  try { action = parseAccountAction(await limitedJson(request)); }
  catch (e) { return reply({ error: e instanceof SyntaxError ? "Невалидна заявка." : e instanceof Error ? e.message : "Невалидна заявка." }, 400); }


  const target = upstream(action);
  const unknown = () => reply({ error: unconfirmedAction }, 503);
  try {
    const response = await qaApiFetch(`${API_BASE_URL}${target.path}`, {
      method: "POST", redirect: "error", headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify(target.body), signal: AbortSignal.timeout(20000), cache: "no-store",
    });
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok) {
      if (response.status >= 500 && (action.action === "delete" || action.action === "cancel")) return unknown();
      const code = typeof (body?.error as { code?: unknown } | undefined)?.code === "string" ? (body!.error as { code: string }).code : "";
      return reply({ error: MESSAGES[code] ?? "Действието не може да се изпълни в момента. Опитай отново." }, response.status >= 500 ? 503 : response.status);
    }
    if (action.action === "checkout" || action.action === "portal") {
      const url = safeStripeUrl(body?.url, action.action);
      return url ? reply({ url }) : reply({ error: "Плащанията временно не са достъпни. Опитай по-късно." }, 503);
    }
    if (action.action === "cancel") {
      const outcome = body?.outcome;
      if (!cancellationOutcome(outcome) ||
          (body?.access_until != null && (typeof body.access_until !== "string" || !Number.isFinite(Date.parse(body.access_until)))))
        return unknown();
      return reply({ outcome,
        access_until: typeof body?.access_until === "string" ? body.access_until : null,
        amount_eur: typeof body?.amount_eur === "number" ? body.amount_eur : null });
    }
    // The account is gone: end this browser's session as well.
    if (body?.deleted !== true) return unknown();
    await db.auth.signOut({ scope: "local" }).catch(() => undefined);
    return reply({ deleted: true });
  } catch {
    return unknown();
  }
}
