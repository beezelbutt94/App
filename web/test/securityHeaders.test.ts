import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import config from "../next.config";

async function siteHeaders(): Promise<Map<string, string>> {
  const rules = await config.headers!();
  const site = rules.find((rule) => rule.source === "/:path*");
  if (!site) throw new Error("site-wide header rule missing");
  return new Map(site.headers.map((h) => [h.key, h.value]));
}

describe("site-wide security headers", () => {
  it("lets this site (and only this site) ask for the location used by onboarding's store search", async () => {
    const onboarding = readFileSync(join(__dirname, "..", "components", "Onboarding.tsx"), "utf8");
    expect(onboarding).toContain("navigator.geolocation.getCurrentPosition");
    const policy = (await siteHeaders()).get("Permissions-Policy") ?? "";
    expect(policy).toMatch(/(?:^|,\s*)geolocation=\(self\)(?:,|$)/);
    expect(policy).not.toMatch(/geolocation=\(\)/);
    expect(policy).not.toMatch(/geolocation=\*/);
  });

  it("keeps camera and microphone switched off and framing denied", async () => {
    const headers = await siteHeaders();
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Permissions-Policy")).toContain("microphone=()");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });
});
