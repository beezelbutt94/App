/**
 * Error reporting and AI cost tracking. Writes go to Supabase (`app_errors`, `ai_usage`) for the
 * admin dashboard and the maintenance agent, and to Sentry when SENTRY_DSN is set. Reporting
 * never throws: losing a log line must not fail the user's request.
 */
import { createHash } from "node:crypto";
import * as Sentry from "@sentry/node";
import { db } from "./supabase.js";
import { redactContext, redactSecrets } from "./security/redact.js";

let sentryReady = false;
function sentry(): typeof Sentry | null {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return null;
  if (!sentryReady) {
    Sentry.init({ dsn, environment: process.env.VERCEL_ENV ?? "development", tracesSampleRate: 0 });
    sentryReady = true;
  }
  return Sentry;
}

/** Same error, same fingerprint: the message with numbers and ids stripped, plus the top stack frame. */
export function fingerprint(err: unknown, route?: string): string {
  const e = err instanceof Error ? err : new Error(String(err));
  const message = e.message.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "<id>").replace(/\d+/g, "<n>");
  const frame = ((e.stack ?? "").split("\n").find((l) => l.includes(" at ") && !l.includes("node_modules")) ?? "")
    .replace(/:\d+(:\d+)?/g, ""); // same function and file, regardless of line moves
  return createHash("sha1").update(`${route ?? ""}|${e.name}|${message}|${frame.trim()}`).digest("hex").slice(0, 16);
}

/**
 * An AI provider that refuses for lack of paid credit is an account setting, not a bug: every such error gets one
 * short fixed message, so it is counted on a single row instead of opening a new error every day.
 */
export function aiBillingProblem(message: string): string | null {
  if (/Free tier users do not have access|RestrictedModelsError|no_providers_available/i.test(message))
    return "AI unavailable: the Vercel AI Gateway account has no paid credit for this model. Add credit (or an Anthropic API key with credit).";
  if (/credit balance is too low/i.test(message))
    return "AI unavailable: the Anthropic API credit balance is too low. Add credit at console.anthropic.com.";
  if (/requires a valid credit card/i.test(message))
    return "AI unavailable: the Vercel AI Gateway needs a credit card on file.";
  return null;
}

/** Supabase returns plain { message, code } objects, not Error instances; keep their message. */
export function toError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (err && typeof err === "object" && "message" in err) return new Error(String((err as { message: unknown }).message));
  return new Error(String(err));
}

export async function reportError(
  err: unknown,
  context: { route?: string; userId?: string | null; level?: "warning" | "error" | "fatal"; extra?: Record<string, unknown> } = {},
): Promise<void> {
  const original = toError(err);
  const billing = aiBillingProblem(original.message);
  const e = new Error(billing ?? redactSecrets(original.message));
  e.name = original.name;
  e.stack = original.stack ? redactSecrets(original.stack) : undefined;
  console.error(context.route ?? "error", e);
  try {
    const result = await db().from("app_errors").insert({
      source: "backend",
      level: billing ? "warning" : context.level ?? "error",
      route: context.route ?? null,
      message: e.message.slice(0, 2000),
      fingerprint: fingerprint(e, context.route),
      context: { stack: e.stack?.split("\n").slice(0, 12).join("\n"),
        ...(context.extra ? redactContext(context.extra) as Record<string, unknown> : {}) },
      user_id: context.userId ?? null,
    });
    if (result.error) throw result.error;
  } catch (logErr) {
    console.error("could not record error", redactSecrets(toError(logErr).message));
  }
  const s = sentry();
  if (s) {
    s.captureException(e, { tags: { route: context.route ?? "unknown" }, user: context.userId ? { id: context.userId } : undefined });
    try {
      if (!(await s.flush(2000))) console.warn("Error reporting flush timed out");
    } catch (flushError) {
      console.warn("Error reporting flush failed", redactSecrets(toError(flushError).message));
    }
  }
}

// USD per million tokens (input, output, cache read). Unknown models are costed as Opus 5.5.
const PRICES: Record<string, [number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-opus-5": [5, 25, 0.5],
  "claude-opus-4-8": [5, 25, 0.5],
  "claude-sonnet-5-5": [2, 10, 0.2],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
  "claude-fable-5-1": [10, 50, 0.25],
};

export function costUsd(model: string, input: number, output: number, cacheRead = 0): number {
  // AI Gateway names models "anthropic/claude-sonnet-5.5"; the price table uses Anthropic's own ids.
  const id = model.replace(/^anthropic\//, "").replace(/\./g, "-");
  const [i, o, c] = PRICES[id] ?? PRICES[model] ?? PRICES["claude-opus-5-5"]!;
  return (input * i + output * o + cacheRead * c) / 1_000_000;
}

export interface UsageContext {
  agent: "structurer" | "nutrition" | "chef" | "dietologist" | "financist" | "logistics" | "cmo" | "ceo" | "blog";
  userId?: string | null;
  menuId?: string | null;
}

export async function recordUsage(
  ctx: UsageContext,
  model: string,
  usage: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null },
  stopReason: string | null,
): Promise<void> {
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  try {
    const result = await db().from("ai_usage").insert({
      agent: ctx.agent,
      user_id: ctx.userId ?? null,
      menu_id: ctx.menuId ?? null,
      model,
      input_tokens: input,
      output_tokens: output,
      cache_read_tokens: cacheRead,
      cost_usd: Number(costUsd(model, input, output, cacheRead).toFixed(6)),
      stop_reason: stopReason,
    });
    if (result.error) throw result.error;
  } catch (err) {
    console.error("could not record AI usage", redactSecrets(toError(err).message));
  }
}
