import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const oidc = vi.hoisted(() => vi.fn());
vi.mock("@vercel/oidc", () => ({ getVercelOidcToken: oidc }));
import { backendHeaders } from "../lib/backendHeaders";
const origin = "https://qa-api.vercel.app";
beforeEach(() => { oidc.mockReset().mockResolvedValue("deployment-proof"); });
afterEach(() => vi.unstubAllEnvs());

describe("protected Preview service identity", () => {
  it("preserves user authentication and adds a separate short-lived workload identity", async () => {
    vi.stubEnv("VERCEL_ENV", "preview"); vi.stubEnv("PREVIEW_API_TRUSTED_ORIGIN", origin);
    expect(await backendHeaders(origin, "user-proof", true)).toEqual({ Authorization: "Bearer user-proof", "Content-Type": "application/json", "x-vercel-trusted-oidc-idp-token": "deployment-proof" });
    expect(oidc).toHaveBeenCalledOnce();
  });
  it.each(["production", "development", ""]) ("never forwards deployment identity outside Preview: %s", async environment => {
    vi.stubEnv("VERCEL_ENV", environment); vi.stubEnv("PREVIEW_API_TRUSTED_ORIGIN", origin);
    expect(await backendHeaders(origin, "user-proof")).toEqual({ Authorization: "Bearer user-proof" });
    expect(oidc).not.toHaveBeenCalled();
  });
  it("does not obtain a workload credential without an explicit trusted origin", async () => {
    vi.stubEnv("VERCEL_ENV", "preview"); vi.stubEnv("PREVIEW_API_TRUSTED_ORIGIN", "");
    expect(await backendHeaders(origin, "user-proof")).toEqual({ Authorization: "Bearer user-proof" });
    expect(oidc).not.toHaveBeenCalled();
  });
  it.each(["https://other.vercel.app", "https://api.koshiyam.app", "https://external.example", "http://qa-api.vercel.app", "https://user:secret@qa-api.vercel.app", "https://qa-api.vercel.app:8443"]) ("refuses to send workload identity to an unapproved target: %s", async target => {
    vi.stubEnv("VERCEL_ENV", "preview"); vi.stubEnv("PREVIEW_API_TRUSTED_ORIGIN", origin);
    await expect(backendHeaders(target, "user-proof")).rejects.toThrow();
    expect(oidc).not.toHaveBeenCalled();
  });
  it("rejects a trusted-origin setting that includes a path", async () => {
    vi.stubEnv("VERCEL_ENV", "preview"); vi.stubEnv("PREVIEW_API_TRUSTED_ORIGIN", origin + "/path");
    await expect(backendHeaders(origin, "user-proof")).rejects.toThrow();
    expect(oidc).not.toHaveBeenCalled();
  });
  it("fails closed when an approved Preview cannot obtain its identity", async () => {
    vi.stubEnv("VERCEL_ENV", "preview"); vi.stubEnv("PREVIEW_API_TRUSTED_ORIGIN", origin);
    oidc.mockRejectedValueOnce(new Error("Unavailable"));
    await expect(backendHeaders(origin, "user-proof")).rejects.toThrow();
    oidc.mockResolvedValueOnce("");
    await expect(backendHeaders(origin, "user-proof")).rejects.toThrow("identity unavailable");
  });
});
