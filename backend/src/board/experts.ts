import { z } from "zod";
import { structuredCall } from "../ai/client.js";
import { BOARD_PROMPTS } from "../ai/boardPrompts.js";
import type { UsageContext } from "../observability.js";

const Advice = z.object({ advice: z.array(z.string().min(5).max(500)).max(4) });

/** Expert narrative has no tools or mutations, cannot change a typed financial/safety hand-off. */
export async function expertAdvice(role: "logistics" | "financist" | "ceo", facts: Record<string, unknown>,
  owner: Omit<UsageContext, "agent"> = {}): Promise<string[]> {
  const result = await structuredCall({schema: Advice, system: BOARD_PROMPTS[role],
    user: JSON.stringify({verified_facts: facts, output_rule: "Short advice only. Do not recalculate totals, invent facts or issue an approval."}),
    effort: "low", maxTokens: 800, timeoutMs: 20_000, usage: {agent: role, ...owner}});
  return result.advice;
}
