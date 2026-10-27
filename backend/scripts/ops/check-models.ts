// Weekly maintenance step: is there a newer Claude model in the family the backend uses?
// Env: ANTHROPIC_API_KEY. Writes newer_model=<id> (or empty) to GITHUB_OUTPUT.
import { appendFile, readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { newerModel } from "./incidents.ts";

async function main() {
  const envSource = await readFile(new URL("../../src/env.ts", import.meta.url), "utf8");
  const current = envSource.match(/AI_MODEL:\s*z\.string\(\)\.default\("([^"]+)"\)/)?.[1];
  if (!current) throw new Error("could not find the AI_MODEL default in src/env.ts");

  const client = new Anthropic();
  const models: { id: string; created_at: string }[] = [];
  for await (const m of client.models.list()) models.push({ id: m.id, created_at: m.created_at });

  const next = newerModel(models, current);
  console.log(`current=${current} newer=${next ?? "none"} (${models.length} models listed)`);
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `current_model=${current}\nnewer_model=${next ?? ""}\n`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
