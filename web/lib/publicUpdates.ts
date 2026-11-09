/** Public updates are derived exclusively from repository releases and explicitly labeled issues.
 * No user-submitted forum content and no unapproved draft is published here.
 */
export type PublicUpdate = {
  type: "release" | "maintenance";
  title: string;
  description: string;
  publishedAt: string;
  url: string;
  startsAt?: string;
  endsAt?: string;
  status?: "scheduled" | "completed";
};
const REPO = "beezelbutt94/App";
const ROOT = "https://api.github.com/repos/" + REPO;
const MAX_TEXT = 280;
const iso = (value: unknown): string | null => {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
};
export function safeGithubLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "github.com" &&
      (url.pathname.startsWith("/" + REPO + "/") || url.pathname === "/" + REPO)
      ? url.toString() : null;
  } catch { return null; }
}
const readable = (value: unknown, fallback: string) => typeof value === "string"
  ? (value.trim().slice(0, MAX_TEXT) || fallback) : fallback;
export function normalizeRelease(value: unknown): PublicUpdate | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (r.draft !== false || r.prerelease !== false) return null;
  const publishedAt = iso(r.published_at);
  const url = safeGithubLink(r.html_url);
  if (!publishedAt || !url) return null;
  return {
    type: "release",
    title: readable(r.name, readable(r.tag_name, "Нова версия")),
    description: readable(r.body, "Публикувана е нова версия на КоШиЯм."),
    publishedAt,
    url,
  };
}
const windowDate = (body: string, key: "START" | "END") => {
  const match = body.match(new RegExp("^" + key + ":[ \\t]*(\\S+)[ \\t]*$", "mi"));
  return match ? iso(match[1]) : null;
};
export function normalizeMaintenance(value: unknown): PublicUpdate | null {
  if (!value || typeof value !== "object") return null;
  const issue = value as Record<string, unknown>;
  if (issue.pull_request) return null;
  // Untrusted issue authors can edit their posts AFTER an official label is applied.
  // Only the repository owner's own notices can ever be published as official.
  const author = issue.user;
  if (!author || typeof author !== "object" ||
      (author as { login?: unknown }).login !== "beezelbutt94") return null;
  const labels = Array.isArray(issue.labels) ? issue.labels : [];
  if (!labels.some((label) => typeof label === "object" && label !== null &&
    (label as { name?: unknown }).name === "maintenance-announcement")) return null;
  const body = typeof issue.body === "string" ? issue.body : "";
  const startsAt = windowDate(body, "START"), endsAt = windowDate(body, "END");
  const publishedAt = iso(issue.created_at), url = safeGithubLink(issue.html_url);
  if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt) || !publishedAt || !url) return null;
  return {
    type: "maintenance",
    title: readable(issue.title, "Планирана поддръжка"),
    description: "Времевият прозорец е обявен официално в хранилището. Подробности и промени — в съобщението.",
    publishedAt,
    startsAt,
    endsAt,
    status: issue.state === "closed" ? "completed" : "scheduled",
    url,
  };
}
export const sortNewestFirst = <T extends PublicUpdate>(updates: T[]) =>
  [...updates].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

/** Best-effort read, server-side only. Failure never invents a maintenance announcement. */
export async function getPublicUpdates(): Promise<PublicUpdate[]> {
  const endpoints = [ROOT + "/releases?per_page=30", ROOT + "/issues?labels=maintenance-announcement&state=all&per_page=30"];
  const responses = await Promise.all(endpoints.map(async (url) => {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/vnd.github+json" },
        next: { revalidate: 600 },
      });
      return response.ok ? await response.json() as unknown : [];
    } catch { return []; }
  }));
  const releases = Array.isArray(responses[0]) ? responses[0].map(normalizeRelease) : [];
  const maintenance = Array.isArray(responses[1]) ? responses[1].map(normalizeMaintenance) : [];
  return sortNewestFirst([...releases, ...maintenance].filter((x): x is PublicUpdate => x !== null));
}
