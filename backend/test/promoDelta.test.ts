import { describe, it, expect, vi } from "vitest";
import { approvedPromoUrl, probePromoHeaders, shouldEnqueueProbe } from "../src/finops/promoDelta.js";

const url = "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html";
const old = { etag: '"version1"', lastModified: null };

const respond = (code: number, headers: Record<string, string> = {}): typeof fetch =>
  vi.fn(async () => new Response(null, { status: code, headers })) as unknown as typeof fetch;

describe("promotion header delta probe", () => {
  it("never allows SSRF, untrusted protocol, authentication, or redirects", () => {
    expect(approvedPromoUrl(url)).toBe(true);
    for (const u of ["http://www.kaufland.bg/", "https://evil.example/x", "https://127.0.0.1/",
      "https://www.kaufland.bg.evil.example/", "https://admin@www.kaufland.bg/",
      "https://www.kaufland.bg:8443/", "https://www.kaufland.bg/#hash"])
      expect(approvedPromoUrl(u)).toBe(false);
  });

  it("uses conditional HEAD without downloading HTML", async () => {
    const request = respond(304);
    const result = await probePromoHeaders(url, old, request);
    expect(result.outcome).toBe("unchanged");
    expect(request).toHaveBeenCalledTimes(1);
    const init = (request as ReturnType<typeof vi.fn>).mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("HEAD");
    expect((init.headers as Record<string, string>)["If-None-Match"]).toBe('"version1"');
    expect(init.redirect).toBe("error");
  });

  it("detects new validators, but never treats missing headers as unchanged", async () => {
    const changed = await probePromoHeaders(url, old, respond(200, { etag: '"version2"' }));
    expect(changed).toMatchObject({ outcome: "changed", etag: '"version2"' });
    const unknown = await probePromoHeaders(url, old, respond(200));
    expect(unknown).toMatchObject({ outcome: "unknown", detail: "no_reliable_validator" });
    const unsupported = await probePromoHeaders(url, old, respond(405));
    expect(unsupported).toMatchObject({ outcome: "unknown", detail: "head_not_supported" });
  });

  it("never triggers new scrape credits after 403 or outage", async () => {
    const outage = await probePromoHeaders(url, old, respond(403));
    expect(outage.outcome).toBe("error");
    expect(shouldEnqueueProbe(outage, null, new Date("2026-11-05"))).toBe(false);
    const rejected = await probePromoHeaders(url, old, vi.fn(async () => { throw Error("redirect"); }) as typeof fetch);
    expect(rejected.outcome).toBe("error");
  });

  it("forces a weekly reconciliation despite a stable ETag", async () => {
    const unchanged = await probePromoHeaders(url, old, respond(304));
    const now = new Date("2026-11-05T12:00:00Z");
    expect(shouldEnqueueProbe(unchanged, "2026-11-04T00:00:00Z", now)).toBe(false);
    expect(shouldEnqueueProbe(unchanged, "2026-10-25T00:00:00Z", now)).toBe(true);
    expect(shouldEnqueueProbe(unchanged, null, now)).toBe(true);
  });
});
