import { apiBaseUrl } from "@/lib/config";
import { parseAccountAction, safeStripeUrl, type AccountAction } from "@/lib/billingPlans";
import { CLEAR_DEVICE_DATA, limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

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
  const { db, user } = await userApi();
  if (!user) return reply({ error: "Влез отново." }, 401);
  let action: AccountAction;
  try { action = parseAccountAction(await limitedJson(request)); }
  catch (e) { return reply({ error: e instanceof SyntaxError ? "Невалидна заявка." : e instanceof Error ? e.message : "Невалидна заявка." }, 400); }
  const { data: { session } } = await db.auth.getSession();
  if (!session) return reply({ error: "Влез отново." }, 401);

  const target = upstream(action);
  try {
    const response = await fetch(`${apiBaseUrl()}${target.path}`, {
      method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify(target.body), signal: AbortSignal.timeout(20000), cache: "no-store",
    });
    const body = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok) {
      const code = typeof (body?.error as { code?: unknown } | undefined)?.code === "string" ? (body!.error as { code: string }).code : "";
      return reply({ error: MESSAGES[code] ?? "Действието не може да се изпълни в момента. Опитай отново." }, response.status >= 500 ? 503 : response.status);
    }
    if (action.action === "checkout" || action.action === "portal") {
      const url = safeStripeUrl(body?.url);
      return url ? reply({ url }) : reply({ error: "Плащанията временно не са достъпни. Опитай по-късно." }, 503);
    }
    if (action.action === "cancel") {
      const outcome = body?.outcome;
      return reply({ outcome: outcome === "refund_pending" || outcome === "trial_cancelled" ? outcome : "cancel_at_period_end",
        access_until: typeof body?.access_until === "string" ? body.access_until : null,
        amount_eur: typeof body?.amount_eur === "number" ? body.amount_eur : null });
    }
    // The account is gone: end this browser's session as well.
    await db.auth.signOut({ scope: "local" });
    return Response.json({ deleted: true }, { status: 200, headers: { ...noStore, ...CLEAR_DEVICE_DATA } });
  } catch {
    return reply({ error: "Няма връзка с услугата. Опитай отново." }, 503);
  }
}
