import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "../env.js";
import { recordUsage, type UsageContext } from "../observability.js";

let client: Anthropic | undefined;

function anthropic(): Anthropic {
  client ??= new Anthropic({ apiKey: env().ANTHROPIC_API_KEY, maxRetries: 3 });
  return client;
}

export class AiError extends Error {
  constructor(
    public readonly reason: "refusal" | "truncated" | "unparseable",
    message: string,
  ) {
    super(message);
  }
}

export type Effort = "low" | "medium" | "high";

/**
 * One structured-output call. The response is validated against `schema` by the SDK.
 * Server-side refusal fallback is enabled ("default" routing), so a safety-classifier decline
 * on the primary model is retried on a fallback model inside the same call.
 */
export async function structuredCall<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  user: string;
  effort: Effort;
  maxTokens?: number;
  usage: UsageContext;
}): Promise<z.infer<S>> {
  const response = await anthropic().beta.messages.parse({
    model: env().AI_MODEL,
    // Non-streaming requests must stay under the SDK's 10-minute expected-duration guard.
    max_tokens: opts.maxTokens ?? 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
    output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
  });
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
