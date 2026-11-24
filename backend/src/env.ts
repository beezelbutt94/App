import { z } from "zod";

const optional = z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().min(20).optional());

const EnvSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: optional,
  // Admin access: the new secret key (sb_secret_…) when set, else the legacy service-role JWT.
  SUPABASE_SECRET_KEY: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  // Direct Anthropic API key; optional, since Vercel AI Gateway (below) can serve every call on its own.
  ANTHROPIC_API_KEY: z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().min(10).optional()),
  // "auto": Anthropic first when a key is set, Vercel AI Gateway when Anthropic is unavailable (no credit, outage).
  // "gateway" or "anthropic" use only that one.
  AI_PROVIDER: z.enum(["auto", "anthropic", "gateway"]).default("auto"),
  // Vercel AI Gateway: billed to the Vercel team. On Vercel the deployment's OIDC token signs in, so no key is needed;
  // AI_GATEWAY_API_KEY is for running elsewhere.
  AI_GATEWAY_API_KEY: z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().optional()),
  AI_GATEWAY_MODEL: z.string().default("anthropic/claude-sonnet-5.5"),
  // Who writes menus and swaps: "auto" = the recipe library (code only), the AI when the library cannot cover the
  // household; "library" = never the AI; "ai" = always the AI agents.
  PLANNER: z.enum(["auto", "library", "ai"]).default("auto"),
  // Not validated here, so a missing or wrong key only breaks billing: stripe() checks it.
  STRIPE_SECRET_KEY: z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().optional()),
  PUBLIC_BASE_URL: z.string().url(), // e.g. https://api.koshiyam.app
  APP_DEEP_LINK: z.string().default("koshiyam://billing"),
  // Where a checkout or portal session started on the website returns to.
  WEB_APP_URL: z.string().url().default("https://koshiyam.app"),
  CRON_SECRET: z.string().min(16),
  // Legacy 0 stays parseable so other API routes keep working; checkout rejects it before Stripe calls.
  STRIPE_REQUIRE_TOS: z.enum(["0", "1"]).default("1"),
  AI_MODEL: z.string().default("claude-opus-5-5"),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/** Validated environment; throws a descriptive error at the first request if anything is missing. */
export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.refine((e) => e.SUPABASE_SECRET_KEY || e.SUPABASE_SERVICE_ROLE_KEY, {
      path: ["SUPABASE_SECRET_KEY"], message: "set SUPABASE_SECRET_KEY (or the legacy SUPABASE_SERVICE_ROLE_KEY)",
    }).safeParse(process.env);
    if (!parsed.success) {
      const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid server configuration: ${missing}`);
    }
    if (process.env.VERCEL_ENV === "preview") {
      const project = new URL(parsed.data.SUPABASE_URL).hostname.replace(/\.$/, "");
      if (project === "vrmcostsvticqtyqycky.supabase.co") {
        throw new Error("Preview API must use an isolated Supabase project");
      }
      for (const value of [parsed.data.PUBLIC_BASE_URL, parsed.data.WEB_APP_URL]) {
        const host = new URL(value).hostname.replace(/\.$/, "");
        if (host === "koshiyam.app" || host.endsWith(".koshiyam.app")) {
          throw new Error("Preview API origins must not point to production");
        }
      }
    }
    cached = parsed.data;
  }
  return cached;
}
