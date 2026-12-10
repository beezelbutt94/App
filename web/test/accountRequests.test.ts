import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ getUser: vi.fn(), getSession: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sessionClient: () => ({ auth }) }));
vi.mock("@/lib/config", () => ({ API_BASE_URL: "https://api.example.invalid" }));
import { POST } from "../app/(bg)/app/api/account/route";
import { DELETE_WORD, DISPLAYED_ACCOUNT_HEADER } from "../lib/billingPlans";

const upstream = vi.fn();
const origin = "https://web.example.invalid";
const consent = { action: "checkout", plan: "monthly", immediate_start_consent: true };
const deleteBody = { action: "delete", confirm: DELETE_WORD };
const send = (body: unknown, id = "A", source = origin) => POST(new Request(origin + "/app/api/account", {
  method: "POST", headers: { origin: source, [DISPLAYED_ACCOUNT_HEADER]: id }, body: JSON.stringify(body),
}));
beforeEach(() => {
  vi.clearAllMocks();
  auth.getSession.mockResolvedValue({ data: { session: { access_token: "current-token" } } });
  auth.getUser.mockResolvedValue({ data: { user: { id: "A" } } });
  auth.signOut.mockResolvedValue({});
  upstream.mockReset();
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => vi.unstubAllGlobals());

describe("account-specific browser actions", () => {
  it("refuses untrusted origins, unverified sessions and missing consent before forwarding", async () => {
    expect((await send(consent, "A", "https://elsewhere.invalid")).status).toBe(403);
    expect(auth.getSession).not.toHaveBeenCalled();
    expect((await send({ ...consent, immediate_start_consent: "true" })).status).toBe(400);
    auth.getUser.mockResolvedValue({ data: { user: null }, error: {} });
    expect((await send(consent)).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([consent, { action: "portal" }, { action: "cancel" }, deleteBody])("refuses stale tab or absent identity for $action", async body => {
    for (const owner of ["B", ""]) expect((await send(body, owner)).status).toBe(409);
    expect(upstream).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it.each(["portal", "checkout"])("forwards only trusted fields and the verified token (%s)", async action => {
    const url = action === "checkout" ? "https://checkout.stripe.com/c/pay/session" : "https://billing.stripe.com/p/session/sample";
    upstream.mockResolvedValue(Response.json({ url, session_id: "private" }));
    const res = await send({ ...consent, action, customer: "other", user_id: "B", price: "other", return_url: "https://evil.invalid" });
    expect(auth.getUser).toHaveBeenCalledWith("current-token");
    expect(upstream).toHaveBeenCalledOnce();
    const [target, init] = upstream.mock.calls[0]!;
    expect(target).toBe("https://api.example.invalid/api/billing/" + (action === "checkout" ? "checkout" : "portal?client=web"));
    expect(init.headers.Authorization).toBe("Bearer current-token");
    expect(init.redirect).toBe("error");
    expect(JSON.parse(init.body)).toEqual(action === "checkout" ?
      { plan: "monthly", locale: "bg", immediate_start_consent: true, client: "web" } : {});
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ url });
  });

  it.each(["https://billing.stripe.com/p/session/sample", "https://user@checkout.stripe.com/",
    "https://checkout.stripe.com:8443/", "blob:https://checkout.stripe.com/sample"])("refuses checkout redirect to %s", async url => {
    upstream.mockResolvedValue(Response.json({ url }));
    expect((await send(consent)).status).toBe(503);
  });

  it("requires a recognized cancellation result", async () => {
    for (const outcome of ["cancel_at_period_end", "trial_cancelled", "refund_pending", null]) {
      upstream.mockResolvedValue(Response.json({ outcome }));
      expect((await send({ action: "cancel" })).status).toBe(outcome ? 200 : 503);
    }
  });

  it("reports deletion only after explicit confirmation, even if local logout fails", async () => {
    upstream.mockResolvedValue(new Response("<html>Sign in</html>"));
    expect((await send(deleteBody)).status).toBe(503);
    expect(auth.signOut).not.toHaveBeenCalled();
    upstream.mockResolvedValue(Response.json({ deleted: true }));
    auth.signOut.mockRejectedValue(new Error("disconnected"));
    const res = await send(deleteBody);
    expect(await res.json()).toEqual({ deleted: true });
    expect(auth.signOut).toHaveBeenCalledOnce();
  });
});
