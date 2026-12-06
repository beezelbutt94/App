import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const m = vi.hoisted(() => ({ purge: vi.fn(), flush: vi.fn() }));
vi.mock("@/lib/offlineDb", () => ({ purgeOfflineCache: m.purge }));
vi.mock("@/lib/shoppingClient", () => ({ flushChecks: m.flush }));
vi.mock("@supabase/ssr", () => ({ createBrowserClient: () => ({ auth: {} }) }));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useMemo: (factory: () => unknown) => factory(),
  useState: (initial: unknown) => [initial === "checking" ? "user" : initial, vi.fn()],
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
