/**
 * The changelog bot. Every pull request merged into `main` becomes one post on /changelog: no person writes it and
 * nothing is invented. A post is shown as deployed only when its merge is not newer than the commit this site was
 * built from in production; anything newer is listed as waiting for deployment. Maintenance work (docs, tests, CI,
 * dependency bumps, release candidates) is left out, and security fixes are announced without their details.
 *
 * The repository is private, so the server needs a read-only token in GITHUB_CHANGELOG_TOKEN. Without it the page
 * shows its empty state; it never falls back to made-up entries.
 */
export type ChangeKind = "feature" | "fix" | "improvement" | "security";
export type ChangePost = {
  id: string; number: number; kind: ChangeKind; area: string; title: string;
  mergedAt: string; day: string; evidenceUrl: string; state: "deployed" | "merged";
};
type Pull = {
  number?: unknown; title?: unknown; merged_at?: unknown; merge_commit_sha?: unknown;
  base?: { ref?: unknown }; user?: { login?: unknown };
};

export const CHANGELOG_REPO = "beezelbutt94/App";
const SKIP_TYPES = new Set(["docs", "test", "tests", "ci", "chore", "build", "finops", "ops", "release", "revert", "style"]);
const SKIP_TITLE = /^(release candidate|publish signed|integrate .* prs?\b|merge\b|bump\b)/i;
const TYPE_KIND: Record<string, ChangeKind> = { feat: "feature", feature: "feature", fix: "fix", perf: "improvement",
  refactor: "improvement", design: "improvement", security: "security" };
const AREAS: [RegExp, string][] = [
  [/android|apk|room/i, "Android приложение"], [/planner|menu|chef|swap/i, "Менюта"],
  [/grocery|shopping|pantry|basket/i, "Покупки"], [/scraper|pricing|price|offer|promo|ingest/i, "Цени и промоции"],
  [/auth|signup|login|onboarding/i, "Вход и регистрация"], [/billing|stripe|payment/i, "Плащания"],
  [/recipe|catalog/i, "Рецепти"], [/web|landing|design|ux|mobile/i, "Сайт"],
];
export const KIND_LABEL: Record<ChangeKind, string> = {
  feature: "Нова функция", fix: "Поправка", improvement: "Подобрение", security: "Сигурност",
};

const sofiaDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date(iso));
const sentence = (text: string) => text ? text[0]!.toLocaleUpperCase("bg") + text.slice(1) : text;

/** One merged pull request as a public post, or null when it is not something users should read about. */
export function toChangePost(raw: unknown, deployedAt: string | null): ChangePost | null {
  const pr = (raw ?? {}) as Pull;
  if (typeof pr.number !== "number" || typeof pr.title !== "string" || typeof pr.merged_at !== "string") return null;
  if (pr.base?.ref !== "main" || typeof pr.merge_commit_sha !== "string" || !/^[a-f0-9]{40}$/.test(pr.merge_commit_sha)) return null;
  if (!Number.isFinite(Date.parse(pr.merged_at))) return null;
  if (typeof pr.user?.login === "string" && /\[bot\]$/.test(pr.user.login)) return null;
  const title = pr.title.trim();
  if (SKIP_TITLE.test(title)) return null;

  const conventional = /^([a-z]+)(?:\(([^)]*)\))?!?:\s*(.+)$/i.exec(title);
  const type = conventional?.[1]?.toLowerCase() ?? "";
  if (SKIP_TYPES.has(type)) return null;
  const scope = conventional?.[2] ?? "";
  let text = (conventional?.[3] ?? title).replace(/\s*\(#\d+\)\s*$/g, "").replace(/^[A-Za-z]+:\s*/, "").trim();
  let kind: ChangeKind = TYPE_KIND[type] ?? (/^(fix|fail closed|prevent|correct)\b/i.test(text) ? "fix"
    : /^(add|restore|introduce|new)\b/i.test(text) ? "feature" : "improvement");
  if (/security|csrf|xss|token|credential|secret/i.test(scope + " " + (type === "security" ? "security" : ""))
    || (type === "fix" && /\bsecurity\b/i.test(scope))) kind = "security";
  // A security fix is announced, not explained: details stay in the private repository.
  if (kind === "security") text = "Подобрена защита на акаунтите и данните";
  const area = AREAS.find(([pattern]) => pattern.test(scope))?.[1] ?? AREAS.find(([pattern]) => pattern.test(title))?.[1] ?? "КоШиЯм";
  const deployed = deployedAt !== null && Date.parse(pr.merged_at) <= Date.parse(deployedAt);
  return {
    id: `pr-${pr.number}`, number: pr.number, kind, area, title: sentence(text).slice(0, 160),
    mergedAt: new Date(pr.merged_at).toISOString(), day: sofiaDay(pr.merged_at),
    evidenceUrl: `https://github.com/${CHANGELOG_REPO}/commit/${pr.merge_commit_sha}`,
    state: deployed ? "deployed" : "merged",
  };
}

export type StoryDay = { day: string; posts: ChangePost[] };

/** Posts as a storyline: newest day first, newest change first within a day, each pull request once. */
export function storyline(posts: readonly ChangePost[]): StoryDay[] {
  const unique = [...new Map(posts.map((p) => [p.id, p])).values()].sort((a, b) => b.mergedAt.localeCompare(a.mergedAt));
  const days = new Map<string, ChangePost[]>();
  for (const post of unique) days.set(post.day, [...(days.get(post.day) ?? []), post]);
  return [...days].map(([day, list]) => ({ day, posts: list }));
}

export function buildChangelog(pulls: unknown, deployedAt: string | null): { deployed: StoryDay[]; waiting: ChangePost[] } {
  const posts = (Array.isArray(pulls) ? pulls : []).map((p) => toChangePost(p, deployedAt)).filter((p): p is ChangePost => p !== null);
  return { deployed: storyline(posts.filter((p) => p.state === "deployed")), waiting: storyline(posts.filter((p) => p.state === "merged")).flatMap((d) => d.posts) };
}

type Env = { GITHUB_CHANGELOG_TOKEN?: string; VERCEL_ENV?: string; VERCEL_GIT_COMMIT_SHA?: string; VERCEL_GIT_COMMIT_REF?: string };

/** Server-side read, cached for ten minutes. Any failure yields an empty changelog, never an invented one. */
export async function loadChangelog(env: Env = process.env as Env, fetcher: typeof fetch = fetch) {
  const token = env.GITHUB_CHANGELOG_TOKEN;
  if (!token) return { configured: false, deployed: [] as StoryDay[], waiting: [] as ChangePost[] };
  const get = async (path: string): Promise<unknown> => {
    try {
      const response = await fetcher(`https://api.github.com/repos/${CHANGELOG_REPO}${path}`, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
        next: { revalidate: 600 },
      } as RequestInit);
      return response.ok ? await response.json() : null;
    } catch { return null; }
  };
  // "Deployed" needs proof: production, built from main, and the date of the exact commit that was built.
  let deployedAt: string | null = null;
  if (env.VERCEL_ENV === "production" && env.VERCEL_GIT_COMMIT_REF === "main" && /^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA ?? "")) {
    const commit = await get(`/commits/${env.VERCEL_GIT_COMMIT_SHA}`) as { commit?: { committer?: { date?: string } } } | null;
    const date = commit?.commit?.committer?.date;
    if (typeof date === "string" && Number.isFinite(Date.parse(date))) deployedAt = date;
  }
  const pulls = await get("/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=100");
  return { configured: true, ...buildChangelog(pulls, deployedAt) };
}
