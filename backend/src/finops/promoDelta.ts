/** Cheap, bounded HEAD probe. HTTP validators are hints, not proof of a current price.
 * No fetch redirects, browser automation, or user-supplied URLs are allowed.
 */
export type PromoValidators = {
  etag: string | null;
  lastModified: string | null;
};
export type ProbeResult = PromoValidators & {
  outcome: "initial" | "changed" | "unchanged" | "unknown" | "error";
  httpStatus: number | null;
  detail: string;
};

export const PROMO_HOSTS = new Set(["www.kaufland.bg", "www.lidl.bg", "tmarket.bg", "cba.bg"]);

/** Explicit retailer allowlist; URLs are configured by an operator, never request parameters. */
export function approvedPromoUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && PROMO_HOSTS.has(url.hostname) &&
      url.username === "" && url.password === "" && !url.port &&
      !url.hash && raw.length <= 2048;
  } catch {
    return false;
  }
}

function safeHeader(raw: string | null): string | null {
  if (!raw || raw.length > 250 || /[\r\n]/.test(raw)) return null;
  return raw;
}

/** Weak ETags are valid change hints; a 304 alone does not verify prices or validity dates. */
export async function probePromoHeaders(
  url: string,
  prior: PromoValidators,
  fetcher: typeof fetch = fetch,
): Promise<ProbeResult> {
  if (!approvedPromoUrl(url)) throw new Error("unapproved retailer source URL");
  const headers: Record<string, string> = { "User-Agent": "KoShiYamPromoProbe/1.0 (+https://koshiyam.app/bot)" };
  if (prior.etag) headers["If-None-Match"] = prior.etag;
  else if (prior.lastModified) headers["If-Modified-Since"] = prior.lastModified;
  try {
    const response = await fetcher(url, {
      method: "HEAD", headers, redirect: "error",
      signal: AbortSignal.timeout(4_000),
      cache: "no-store",
    });
    if (response.status === 304) {
      return {
        ...prior, outcome: prior.etag || prior.lastModified ? "unchanged" : "unknown",
        httpStatus: 304, detail: "not_modified_hint",
      };
    }
    if (response.status === 405 || response.status === 501) {
      return { ...prior, outcome: "unknown", httpStatus: response.status, detail: "head_not_supported" };
    }
    if (!response.ok) {
      return { ...prior, outcome: "error", httpStatus: response.status, detail: "http_error" };
    }
    const etag = safeHeader(response.headers.get("etag"));
    const lastModified = safeHeader(response.headers.get("last-modified"));
    if (!etag && !lastModified) {
      return { ...prior, outcome: "unknown", httpStatus: response.status, detail: "no_reliable_validator" };
    }
    const hasPrior = prior.etag !== null || prior.lastModified !== null;
    const comparable = etag !== null && prior.etag !== null ? etag === prior.etag :
      lastModified !== null && prior.lastModified !== null && lastModified === prior.lastModified;
    return { etag, lastModified, outcome: !hasPrior ? "initial" : comparable ? "unchanged" : "changed",
      httpStatus: response.status, detail: comparable ? "same_validator_hint" : "new_validator_hint" };
  } catch {
    return { ...prior, outcome: "error", httpStatus: null, detail: "network_or_redirect_error" };
  }
}

/** Weekly reconciliation even when a feed falsely holds the same ETag. */
export function shouldEnqueueProbe(result: ProbeResult, lastCaptured: string | null, now: Date): boolean {
  if (result.outcome === "error") return false; // Retry next cron, do not spend on outages.
  if (result.outcome === "changed" || result.outcome === "initial") return true;
  if (!lastCaptured) return true;
  const past = Date.parse(lastCaptured);
  return !Number.isFinite(past) || now.getTime() - past >= 7 * 24 * 60 * 60 * 1000;
}
