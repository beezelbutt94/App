import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const m = vi.hoisted(() => ({ purge: vi.fn(), flush: vi.fn(), feedback: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/offlineDb", () => ({ purgeOfflineCache: m.purge, clearOfflineUser: m.purge }));
vi.mock("@/lib/shoppingClient", () => ({ flushChecks: m.flush }));
vi.mock("@supabase/ssr", () => ({ createBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { id: "qa-user" } } } }), signOut: m.signOut } }) }));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useMemo: (factory: () => unknown) => factory(),
  useState: (initial: unknown) => [initial === "checking" ? "user" : initial === "" ? "ИЗТРИЙ" : initial, m.feedback],
  useEffect: () => undefined,
}));
import AccountSettings from "../components/AccountSettings";
import { AuthNav } from "../components/AuthNav";
import OfflineSignOut from "../components/OfflineSignOut";

const account = () => AccountSettings({
  userId: "qa-user", email: "qa@example.invalid", pendingEmail: null, hasPassword: true, usesGoogle: false,
  subscription: { kind: "none" }, subscriptionUnavailable: false, premium: false, roles: [], billing: null,
});

function find(node: ReactNode, predicate: (element: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) { const match = find(child, predicate); if (match) return match; }
  } else if (node && typeof node === "object" && "type" in node && "props" in node) {
    const element = node as ReactElement<Record<string, unknown>>;
    if (predicate(element)) return element;
    if (element.type === OfflineSignOut) return find(OfflineSignOut(element.props), predicate);
    return find(element.props.children as ReactNode, predicate);
  }
}

beforeEach(() => {
  m.feedback.mockReset(); m.signOut.mockReset();
  vi.useFakeTimers();
  m.purge.mockReset().mockResolvedValue(undefined);
  m.flush.mockReset().mockResolvedValue({ sent: 0, left: 0, signedOut: false });
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("private offline data at sign-out", () => {
  it.each([
    ["account settings", account],
    ["Bulgarian public navigation", () => AuthNav({ lang: "bg" })],
    ["English public navigation", () => AuthNav({ lang: "en" })],
  ])("%s clears device data before submitting sign-out", async (_name, render) => {
    const form = find(render(), element => element.type === "form" && element.props.action === "/app/sign-out");
    expect(form).toBeDefined();
    expect(form!.props.onSubmit).toBeTypeOf("function");
    const submit = vi.fn();
    const preventDefault = vi.fn();
    await (form!.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault, currentTarget: { submit } });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(m.purge).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledOnce();
    expect(m.purge.mock.invocationCallOrder[0]).toBeLessThan(submit.mock.invocationCallOrder[0]!);
  });

  it("still signs out if device storage is unavailable", async () => {
    m.purge.mockRejectedValue(new Error("IndexedDB denied"));
    const form = find(account(), element => element.type === "form" && element.props.action === "/app/sign-out")!;
    const submit = vi.fn();
    await (form.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {}, currentTarget: { submit } });
    expect(submit).toHaveBeenCalledOnce();
  });

  it.each([true, false])("successful account deletion clears local copies before leaving (storage available: %s)", async available => {
    if (!available) m.purge.mockRejectedValue(new Error("IndexedDB denied"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ deleted: true })));
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    const form = find(account(), element => element.type === "form" && !!find(element.props.children as ReactNode,
      child => child.type === "input" && child.props.id === "delete-word"))!;
    await (form.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {} });
    expect(m.purge).toHaveBeenCalledOnce();
    expect(assign).toHaveBeenCalledWith("/");
    expect(m.purge.mock.invocationCallOrder[0]).toBeLessThan(assign.mock.invocationCallOrder[0]!);
  });

  it.each(["transport", "bad response", "gateway"])("treats uncertain deletion as private and never retries (%s)", async cause => {
    const fetch = vi.fn(async () => {
      if (cause === "transport") throw Error("lost reply");
      return Response.json({}, { status: cause === "gateway" ? 504 : 200 });
    });
    vi.stubGlobal("fetch", fetch);
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    const form = find(account(), element => element.type === "form" && !!find(element.props.children as ReactNode,
      child => child.type === "input" && child.props.id === "delete-word"))!;
    await (form.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {} });
    expect(fetch).toHaveBeenCalledOnce();
    expect(m.purge).toHaveBeenCalledWith("qa-user");
    expect(m.feedback).toHaveBeenCalledWith("check-account");
    expect(m.feedback).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining("Не повтаряй заявката") }));
    expect(m.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(assign).not.toHaveBeenCalled();
  });

  it("keeps local copies when account deletion is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "denied" }, { status: 403 })));
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    const form = find(account(), element => element.type === "form" && !!find(element.props.children as ReactNode,
      child => child.type === "input" && child.props.id === "delete-word"))!;
    await (form.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {} });
    expect(m.purge).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
