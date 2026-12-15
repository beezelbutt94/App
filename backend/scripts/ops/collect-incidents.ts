// Daily maintenance step: gather the last 24 h of incidents into ops-report/incidents.md
// and tell the workflow whether Claude should look at them.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; optional SENTRY_AUTH_TOKEN + SENTRY_ORG.
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { LIBRARY } from "../../src/library/recipes.ts";
import { hasIncidents, renderIncidents, type Incidents, type SentryIssue } from "./incidents.ts";

const HOURS = Number(process.env.WINDOW_HOURS ?? 24);
const since = new Date(Date.now() - HOURS * 3600_000).toISOString();

async function sentryIssues(): Promise<SentryIssue[]> {
  const token = process.env.SENTRY_AUTH_TOKEN;
  const org = process.env.SENTRY_ORG;
  if (!token || !org) return [];
  const url = `https://sentry.io/api/0/organizations/${encodeURIComponent(org)}/issues/` +
    `?query=${encodeURIComponent("is:unresolved")}&statsPeriod=${HOURS}h&sort=freq&limit=25`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Sentry API ${res.status}`);
  return (await res.json()) as SentryIssue[];
}

async function main() {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const [errors, scrapers, menus, events, requests, tickets, cities, sentry] = await Promise.all([
    db.from("app_errors").select("source, level, route, message, fingerprint, created_at")
      .is("resolved_at", null).gte("created_at", since).limit(1000),
    db.from("scraper_runs").select("source, chain_code, status, error, started_at")
      .in("status", ["failed", "degraded"]).gte("started_at", since).order("started_at", { ascending: false }).limit(50),
    db.from("menus").select("error, created_at").eq("status", "failed").gte("created_at", since).limit(200),
    db.from("stripe_events").select("id, type, error, received_at")
      .not("error", "is", null).gte("received_at", since).limit(50),
    db.from("store_requests").select("chain_code, city, note, created_at")
      .eq("status", "open").gte("created_at", since).limit(50),
    db.from("support_tickets").select("tag, message, recipe_name, app_version, created_at")
      .eq("status", "open").gte("created_at", since).order("created_at", { ascending: false }).limit(100),
    // The cities the app itself offers: the only city names a missing-store request may show in the brief.
    db.rpc("store_cities"),
    sentryIssues().catch((e: Error) => {
      console.warn(`Sentry skipped: ${e.message}`);
      return [];
    }),
  ]);
  const failed = [errors, scrapers, menus, events, requests, tickets, cities].find((r) => r.error);
  if (failed?.error) throw new Error(`Supabase query failed: ${failed.error.message}`);

  const incidents: Incidents = {
    errors: errors.data ?? [], scrapers: scrapers.data ?? [], failedMenus: menus.data ?? [],
    stripeEvents: events.data ?? [], storeRequests: requests.data ?? [], tickets: tickets.data ?? [], sentry,
  };
  await mkdir("ops-report", { recursive: true });
  const knownRecipes = new Set(LIBRARY.flatMap((recipe) => [recipe.name.bg, recipe.name.en]));
  const knownCities = new Set(((cities.data ?? []) as { city: unknown }[])
    .map((row) => row.city).filter((city): city is string => typeof city === "string"));
  await writeFile("ops-report/incidents.md", renderIncidents(incidents, since, { knownRecipes, knownCities }));
  const any = hasIncidents(incidents);
  console.log(any ? "Incidents found; brief written to ops-report/incidents.md" : "No incidents.");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `has_incidents=${any}\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
