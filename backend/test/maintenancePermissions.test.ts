import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("maintenance action permission compatibility", () => {
  it("keeps every prompt-driven action in explicit default permission mode", () => {
    const workflow = readFileSync(new URL("../../.github/workflows/maintenance.yml", import.meta.url), "utf8");
    const actions = [...workflow.matchAll(/^\s+uses: anthropics\/claude-code-action@[0-9a-f]{40}\b/gm)];
    const args = [...workflow.matchAll(/claude_args: >-\n((?: {12}[^\n]*\n)+)/g)].map((match) => match[1]!);
    expect(actions.length).toBeGreaterThan(0);
    expect(args).toHaveLength(actions.length);
    for (const command of args) {
      expect(command).toMatch(/(?:^|\s)--permission-mode\s+default(?:\s|$)/);
      expect(command).not.toMatch(/--permission-mode\s+auto\b/);
    }
  });
});
