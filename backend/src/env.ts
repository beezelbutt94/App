import { z } from "zod";

const optional = z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().min(20).optional());

const EnvSchema = z.object({
  SUPABASE_URL: z.string().url(),
  // Admin access: the new secret key (sb_secret_…) when set, else the legacy service-role JWT.
  SUPABASE_SECRET_KEY: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  ANTHROPIC_API_KEY: z.string().min(10),
  // Not validated here, so a missing or wrong key only breaks billing: stripe() checks it.
  STRIPE_SECRET_KEY: z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined), z.string().optional()),
  PUBLIC_BASE_URL: z.string().url(), // e.g. https://api.viraltrending.online
  APP_DEEP_LINK: z.string().default("koshiyam://billing"),
  CRON_SECRET: z.string().min(16),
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
    cached = parsed.data;
  }
  return cached;
}
