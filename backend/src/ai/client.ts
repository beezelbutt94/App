import { AsyncLocalStorage } from "node:async_hooks";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getVercelOidcToken } from "@vercel/oidc";
import type { z } from "zod";
import { env } from "../env.js";
import { recordUsage, type UsageContext } from "../observability.js";
import { redactSecrets } from "../security/redact.js";

export const GATEWAY_URL = "https://ai-gateway.vercel.sh";

export type Provider = "anthropic" | "gateway";

let direct: Anthropic | undefined;

function anthropic(): Anthropic {
  direct ??= new Anthropic({ apiKey: env().ANTHROPIC_API_KEY, maxRetries: 3 });
  return direct;
}

/** Vercel AI Gateway through its Anthropic-compatible API. The OIDC token is short-lived, so it is read per call. */
async function gateway(): Promise<Anthropic> {
  const apiKey = env().AI_GATEWAY_API_KEY ?? (await getVercelOidcToken().catch(() => ""));
  if (!apiKey) throw new AiError("unavailable", "AI Gateway: no AI_GATEWAY_API_KEY and no Vercel OIDC token");
  return new Anthropic({ apiKey, baseURL: GATEWAY_URL, maxRetries: 2 });
}

/** Providers to try, in order. */
export function providers(e: { AI_PROVIDER: "auto" | "anthropic" | "gateway"; ANTHROPIC_API_KEY?: string } = env()): Provider[] {
  if (e.AI_PROVIDER === "anthropic") return ["anthropic"];
  if (e.AI_PROVIDER === "gateway") return ["gateway"];
  return e.ANTHROPIC_API_KEY ? ["anthropic", "gateway"] : ["gateway"];
}

/**
 * Whether Vercel AI Gateway can serve calls (for /api/health): signed in, and the team has gateway credit.
 * Reads the credit balance (a free call); the amount itself is not exposed.
 */
export async function gatewayStatus(fetcher: typeof fetch = fetch): Promise<"ready" | "no_credit" | "no_sign_in" | "error"> {
  const token = env().AI_GATEWAY_API_KEY ?? (await getVercelOidcToken().catch(() => ""));
  if (!token) return "no_sign_in";
  try {
    const res = await fetcher(`${GATEWAY_URL}/v1/credits`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000),
    });
    if (res.status === 401 || res.status === 403) return "no_sign_in";
    if (!res.ok) return "error";
    const body = (await res.json()) as { balance?: string };
    return Number(body.balance ?? 0) > 0 ? "ready" : "no_credit";
  } catch {
    return "error";
  }
}

export class AiError extends Error {
  constructor(
    public readonly reason: "refusal" | "truncated" | "unparseable" | "unavailable" | "timeout",
    message: string,
  ) {
    super(message);
  }
}

export type Effort = "low" | "medium" | "high";

const deadlines = new AsyncLocalStorage<number>();
/** An AI call needs at least this long; with less left before the deadline it is not started. */
const MIN_CALL_MS = 5_000;

/**
 * Runs `work` with every AI call inside it bounded by `deadline` (epoch ms), retries included. A call that would
 * start or run past it fails with AiError("timeout"), so a menu run ends (and is recorded as failed) before the
 * platform stops the function, instead of leaving the menu "generating".
 */
export function withAiDeadline<T>(deadline: number, work: () => Promise<T>): Promise<T> {
  return deadlines.run(deadline, work);
}

/**
 * The AI provider cannot serve requests right now, for a reason no retry by the user fixes: the account is out of
 * credit, the key is wrong, or the service is rate-limited or overloaded. The user is told the menu service is
 * temporarily unavailable rather than that their budget is too tight.
 */
export function aiUnavailable(err: unknown): boolean {
  if (err instanceof AiError) return err.reason === "unavailable";
  if (err instanceof Anthropic.APIConnectionError) return true;
  if (!(err instanceof Anthropic.APIError)) return false;
  if (err.status === 401 || err.status === 402 || err.status === 403 || err.status === 429 || err.status === 529 ||
      (err.status ?? 0) >= 500) {
    return true;
  }
  return err.status === 400 && /credit balance|billing|insufficient (funds|credits)/i.test(err.message);
}

/**
 * One structured-output call. The response is validated against `schema` here (not by the SDK's parse helper, which
 * throws its own error before the stop reason can be read). Providers are tried in order (see providers()); the next
 * one is used only when the previous one is unavailable, never after a refusal or a bad answer. On the direct API,
 * server-side refusal fallback is enabled ("default" routing), so a safety-classifier decline on the primary model is
 * retried on a fallback model inside the same call.
 */
export async function structuredCall<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  user: string;
  effort: Effort;
  maxTokens?: number;
  timeoutMs?: number;
  usage: UsageContext;
}): Promise<z.infer<S>> {
  const order = providers();
  const deadline = deadlines.getStore();
  let lastError: unknown;
  for (const [index, provider] of order.entries()) {
    const left = deadline === undefined ? Infinity : deadline - Date.now();
    if (left < MIN_CALL_MS) throw new AiError("timeout", "no time left for another AI call");
    try {
      return await callOnce(provider, opts, left);
    } catch (err) {
      if (deadline !== undefined && Date.now() >= deadline - 1_000 &&
          (err instanceof Anthropic.APIUserAbortError || err instanceof Anthropic.APIConnectionTimeoutError)) {
        throw new AiError("timeout", "the AI call did not finish before the deadline");
      }
      lastError = err;
      if (!aiUnavailable(err) || index === order.length - 1) throw err;
      console.warn(`AI provider ${provider} unavailable, trying ${order[index + 1]}:`, redactSecrets(err instanceof Error ? err.message : String(err)));
    }
  }
  throw lastError;
}

async function callOnce<S extends z.ZodType>(provider: Provider, opts: {
  schema: S; system: string; user: string; effort: Effort; maxTokens?: number; timeoutMs?: number; usage: UsageContext;
}, left = Infinity): Promise<z.infer<S>> {
  const common = {
    // Non-streaming requests must stay under the SDK's 10-minute expected-duration guard.
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    messages: [{ role: "user" as const, content: opts.user }],
    output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
  };
  // A call's own timeout allows no retries; a deadline bounds the whole call, retries included.
  const requestOptions = {
    ...(opts.timeoutMs ? { timeout: Math.min(opts.timeoutMs, left), maxRetries: 0 } : Number.isFinite(left) ? { timeout: left } : {}),
    ...(Number.isFinite(left) ? { signal: AbortSignal.timeout(left) } : {}),
  };
  const response = provider === "anthropic"
    ? await anthropic().beta.messages.create({
      ...common, model: env().AI_MODEL, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    }, requestOptions)
    : await (await gateway()).beta.messages.create({ ...common, model: env().AI_GATEWAY_MODEL }, requestOptions);
  // Every call is costed, including declined, truncated and invalid ones (they are billed too).
  await recordUsage(opts.usage, response.model, response.usage, response.stop_reason);
  if (response.stop_reason === "refusal") {
    throw new AiError("refusal", `model declined (${response.stop_details?.category ?? "unknown"})`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new AiError("truncated", "model output was cut off at max_tokens");
  }
  return parseOutput(opts.schema, response.content);
}

/**
 * The answer's first text block as `schema`. The API enforces the JSON shape, but not every limit of the schema
 * (lengths, counts, minimums), so the whole schema is checked here; any failure is the model's, not ours.
 */
export function parseOutput<S extends z.ZodType>(schema: S, content: { type: string; text?: string }[]): z.infer<S> {
  const text = content.find((block) => block.type === "text")?.text;
  if (text === undefined) throw new AiError("unparseable", "model output had no text");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiError("unparseable", "model output was not valid JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const where = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    throw new AiError("unparseable", `model output did not match the schema (${where})`);
  }
  return parsed.data as z.infer<S>;
}
