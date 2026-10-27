import { z } from "zod";

const EnvSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  ANTHROPIC_API_KEY: z.string().min(10),
  // Optional so the rest of the API keeps working before billing is set up; stripe() enforces it.
  STRIPE_SECRET_KEY: z.string().startsWith("sk_").optional(),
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
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid server configuration: ${missing}`);
    }
    cached = parsed.data;
  }
  return cached;
}
