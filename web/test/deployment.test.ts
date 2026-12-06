import { describe, expect, it } from "vitest";
import { deployment, qaApis, qaDb } from "../lib/deployment";
import config from "../next.config";

const qa = {
  VERCEL_ENV: "preview", NODE_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: qaDb,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test_only_fixture",
  ADMIN_API_BASE_URL: qaApis[0], API_BASE_URL: qaApis[0],
};

describe("deployment endpoints", () => {
  it("retains production endpoints only in the production environment", () => {
    expect(deployment({ VERCEL_ENV: "production" }).api).toBe("https://api.koshiyam.app");
    expect(deployment({ NODE_ENV: "production" }).mode).toBe("public");
    expect(deployment({ VERCEL_ENV: "production", VERCEL_TARGET_ENV: "qa" }).mode).toBe("public");
  });
  it("uses the same QA origin for the ordinary and admin API", () => {
    expect(deployment(qa)).toMatchObject({ mode: "qa", api: qaApis[0], db: qaDb });
  });
  it.each([
    { ADMIN_API_BASE_URL: "https://api.koshiyam.app" },
    { API_BASE_URL: undefined }, { ADMIN_API_BASE_URL: qaApis[1] },
    { NEXT_PUBLIC_SUPABASE_URL: "https://vrmcostsvticqtyqycky.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_ANON_KEY: "" },
    { API_BASE_URL: "https://evil.vercel.app", ADMIN_API_BASE_URL: "https://evil.vercel.app" },
    { NEXT_PUBLIC_SUPABASE_URL: qaDb + "/?host=example" },
  ])("makes a partial or unsafe preview inert", (patch) => {
    expect(deployment({ ...qa, ...patch })).toEqual({
      mode: "public", api: "https://disabled.invalid", db: "https://disabled.invalid",
    });
  });
  it("pins CSP to the selected project and only offers location inside the app", async () => {
    const headers = await config.headers!();
    const rules = headers.flatMap(section => section.headers.map(h => ({ ...h, source: section.source })));
    const policy = rules.find(h => h.key === "Content-Security-Policy")!.value;
    const target = deployment(process.env);
    const connections = policy.split("; ").find(s => s.startsWith("connect-src"));
    expect(connections).toBe("connect-src 'self'" + (target.mode === "public" ? "" :
      " " + target.db + " " + target.db.replace("https:", "wss:")));
    expect(rules.filter(h => h.key === "Permissions-Policy").map(({ source, value }) => [source, value]))
      .toEqual([
        ["/:path*", "camera=(), microphone=(), geolocation=()"],
        ["/app/:path*", "camera=(), microphone=(), geolocation=(self)"],
      ]);
  });
});
