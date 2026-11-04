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
    public readonly reason: "refusal" | "truncated" | "unparseable" | "unavailable",
    message: string,
  ) {
    super(message);
  }
}

export type Effort = "low" | "medium" | "high";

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
 * One structured-output call. The response is validated against `schema` by the SDK. Providers are tried in order
 * (see providers()); the next one is used only when the previous one is unavailable, never after a refusal or a bad
 * answer. On the direct API, server-side refusal fallback is enabled ("default" routing), so a safety-classifier
 * decline on the primary model is retried on a fallback model inside the same call.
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
  let lastError: unknown;
  for (const [index, provider] of order.entries()) {
    try {
      return await callOnce(provider, opts);
    } catch (err) {
      lastError = err;
      if (!aiUnavailable(err) || index === order.length - 1) throw err;
      console.warn(`AI provider ${provider} unavailable, trying ${order[index + 1]}:`, redactSecrets(err instanceof Error ? err.message : String(err)));
    }
  }
  throw lastError;
}

async function callOnce<S extends z.ZodType>(provider: Provider, opts: {
  schema: S; system: string; user: string; effort: Effort; maxTokens?: number; timeoutMs?: number; usage: UsageContext;
}): Promise<z.infer<S>> {
  const common = {
    // Non-streaming requests must stay under the SDK's 10-minute expected-duration guard.
    max_tokens: opts.maxTokens ?? 16000,
    system: opts.system,
    messages: [{ role: "user" as const, content: opts.user }],
    output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
  };
  const requestOptions = opts.timeoutMs ? { timeout: opts.timeoutMs, maxRetries: 0 } : undefined;
  const response = provider === "anthropic"
    ? await anthropic().beta.messages.parse({
      ...common, model: env().AI_MODEL, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    }, requestOptions)
    : await (await gateway()).beta.messages.parse({ ...common, model: env().AI_GATEWAY_MODEL }, requestOptions);
  // Every call is costed, including declined and truncated ones (they are billed too).
  await recordUsage(opts.usage, response.model, response.usage, response.stop_reason);
  if (response.stop_reason === "refusal") {
    throw new AiError("refusal", `model declined (${response.stop_details?.category ?? "unknown"})`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new AiError("truncated", "model output was cut off at max_tokens");
  }
  if (response.parsed_output === null || response.parsed_output === undefined) {
    throw new AiError("unparseable", "model output did not match the schema");
  }
  return response.parsed_output as z.infer<S>;
}
