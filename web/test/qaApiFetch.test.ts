import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { qaApiFetch } from "@/lib/qaApiFetch";
import { GET } from "../app/(bg)/app/api/qa-status/route";
import { qaApis, qaDb } from "@/lib/deployment";

const api = qaApis[1];
const key = Symbol.for("@vercel/request-context");
const globals = globalThis as unknown as Record<symbol, unknown>;
const original = globals[key];
const upstream = vi.fn();
const trusted = "x-vercel-trusted-oidc-idp-token";
const health = { ok: true, planner: { mode: "library" }, price_data_fresh: {}, extra: "private" };
function identity(extra: Record<string, unknown> = {}) {
  const claims = {
    project_id: "prj_UVO4NnlinXLeENVoCuAkkiAWTGIq", environment: "preview", deployment_id: "dpl_test",
    iss: "https://oidc.vercel.com", aud: "https://vercel.com/bigar1234-7811",
    exp: Math.floor(Date.now() / 1000) + 500, ...extra,
  };
  const token = "mock." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".fixture";
  globals[key] = { get: () => ({ headers: { "x-vercel-oidc-token": token } }) };
  return token;
}
beforeEach(() => {
  for (const [k,v] of Object.entries({
    KOSHIYAM_QA_OIDC: "1", VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
    VERCEL_DEPLOYMENT_ID: "dpl_test", VERCEL_GIT_COMMIT_REF: "fix/backend-npm-script-approval",
    KSY_PUBLIC_MODE: "qa", KSY_PUBLIC_DB_ORIGIN: qaDb, KSY_PUBLIC_API_ORIGIN: api,
    API_BASE_URL: api, ADMIN_API_BASE_URL: api, NEXT_PUBLIC_SUPABASE_URL: qaDb,
  })) vi.stubEnv(k,v);
  vi.stubGlobal("fetch",upstream.mockReset().mockImplementation(async () => Response.json(health)));
  identity();
});
afterEach(() => {
  if (original === undefined) delete globals[key];
  else globals[key] = original;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("probes only health and returns only transport status", async () => {
  const result = await GET();
  expect(result.headers.get("Cache-Control")).toContain("no-store");
  expect(await result.json()).toEqual({ transport: "reachable" });
  const [url, opts] = upstream.mock.calls[0];
  expect(url).toBe(api + "/api/health");
  expect(opts).toMatchObject({ method: "GET", redirect: "manual", cache: "no-store", credentials: "omit" });
  expect(opts.headers.has(trusted)).toBe(true);
  expect(opts.headers.has("Authorization")).toBe(false);
});
it("preserves user authorization and fetches a fresh identity for every request", async () => {
  for (const index of [1,2]) {
    const token = identity({ index });
    await qaApiFetch(api + "/api/plan/generate", { headers: { Authorization: "Bearer fixture" } });
    const headers = upstream.mock.lastCall![1].headers;
    expect(headers.get(trusted)).toBe(token);
    expect(headers.get("authorization")).toBe("Bearer fixture");
  }
});
it.each(["VERCEL_ENV","VERCEL_TARGET_ENV","KSY_PUBLIC_MODE","VERCEL_GIT_COMMIT_REF","KOSHIYAM_QA_OIDC","ADMIN_API_BASE_URL","NEXT_PUBLIC_SUPABASE_URL"])("fails closed on %s", async k => {
  vi.stubEnv(k, "production");
  expect((await GET()).status).toBe(404);
  expect(upstream).not.toHaveBeenCalled();
});
it("never sends a platform token in production", async () => {
  vi.stubEnv("VERCEL_ENV","production");
  await qaApiFetch("https://api.koshiyam.app/api/health",{});
  expect(upstream.mock.lastCall![1]).toEqual({});
});
it("rejects a different host, port or out-of-scope path", async () => {
  for (const url of [api+".evil.test/api/health", api+"@evil.test/api/health",api+":445/api/health",api+"/api/../preview","https://api.koshiyam.app/api/health"]) {
    await expect(qaApiFetch(url,{})).rejects.toThrow();
  }
  expect(upstream).not.toHaveBeenCalled();
});
it("does not fall back to a build token or accept expired and unrelated identities", async () => {
  vi.stubEnv("VERCEL_OIDC_TOKEN", identity());
  delete globals[key];
  expect(await (await GET()).json()).toEqual({ transport:"missing_identity" });
  for (const extra of [{exp:1},{environment:"production"},{project_id:"unknown"},{deployment_id:"other"}]) {
    identity(extra);
    expect((await GET()).status).toBe(503);
  }
  expect(upstream).not.toHaveBeenCalled();
});
it("rejects a redirect, login HTML and denial without exposing the response or retrying", async () => {
  for (const [r, value] of [
    [Response.redirect("https://example.test/private"), "redirect"],
    [new Response("private"), "invalid_health"],
    [new Response("private",{status:403}), "denied"],
  ] as const) {
    upstream.mockResolvedValueOnce(r);
    const result = await GET();
    const output = await result.text();
    expect(result.status).toBe(503);
    expect(output).toContain(value);
    expect(output).not.toContain("private");
  }
  expect(upstream).toHaveBeenCalledTimes(3);
});
