#!/usr/bin/env node
// PreToolUse hook wired in .claude/settings.json: asks for confirmation before destructive SQL.
import { decide } from "./sql-guard.mjs";

let input = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) input += chunk;
try {
  const decision = decide(JSON.parse(input));
  if (decision) process.stdout.write(JSON.stringify(decision));
} catch {
  // Unreadable input is no reason to stop work; the normal permission flow still applies.
}
