// Keeps the shipped articles in the database in step with the repository.
//
// The site reads its articles from the database. The copies in web/content/blog/seed.ts are what the
// repository ships, and the seed step puts them there. Inserting a shipped article only when it is missing
// leaves every later correction of its text unpublished, so the seed step also rewrites the rows it created
// itself. It never touches an article written by the agents or by the founder, and it never changes a row's
// address (slug), its status or its dates: a shipped article the founder withdrew stays withdrawn.

/** A shipped article as web/content/blog/seed.ts builds it. */
export interface ShippedPost { locale: string; slug: string; source_ref: string; [column: string]: unknown }

/** A row of public.blog_posts, read with at least the columns below and SHIPPED_COLUMNS. */
export interface StoredPost { id: number; locale: string; slug: string; source_ref: string | null; origin: string; [column: string]: unknown }

/** What the seed step may rewrite on a row it created: the article's text and where it is listed. */
export const SHIPPED_COLUMNS = ["section", "food_category", "tags", "title", "summary", "body", "sources"] as const;

export interface SeedPlan {
  /** Shipped articles the database does not hold yet. */
  insert: ShippedPost[];
  /** Rows the seed step created whose text differs from the shipped article, with the columns to rewrite. */
  update: { id: number; locale: string; slug: string; changes: Record<string, unknown> }[];
  /** Rows that already match the shipped article. */
  unchanged: number;
  /** Rows that carry a shipped article's reference but were not created by the seed step. Left alone. */
  foreign: { id: number; locale: string; slug: string; origin: string }[];
}

/** JSON with object keys in a fixed order, so a value read back from a jsonb column compares equal to the value sent. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * Compares the shipped articles with the rows that carry their references and says what the seed step has to do.
 * An article and its row belong together when they have the same reference (`seed:<key>`) and language.
 */
export function planSeedSync(shipped: ShippedPost[], stored: StoredPost[]): SeedPlan {
  const rows = new Map<string, StoredPost>();
  for (const row of stored) if (row.source_ref) rows.set(`${row.source_ref}|${row.locale}`, row);
  const plan: SeedPlan = { insert: [], update: [], unchanged: 0, foreign: [] };
  for (const post of shipped) {
    const row = rows.get(`${post.source_ref}|${post.locale}`);
    if (!row) { plan.insert.push(post); continue; }
    if (row.origin !== "seed") { plan.foreign.push({ id: row.id, locale: row.locale, slug: row.slug, origin: row.origin }); continue; }
    const changes: Record<string, unknown> = {};
    for (const column of SHIPPED_COLUMNS) {
      if (canonical(post[column]) !== canonical(row[column])) changes[column] = post[column] ?? null;
    }
    if (Object.keys(changes).length) plan.update.push({ id: row.id, locale: row.locale, slug: row.slug, changes });
    else plan.unchanged += 1;
  }
  return plan;
}
