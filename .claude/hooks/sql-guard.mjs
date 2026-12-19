/**
 * Destructive SQL is never auto-approved in this repository (see .claude/settings.json).
 * These checks read the text Claude is about to run. They are a seatbelt against a mistaken
 * statement, not a security boundary around the database.
 */

const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);
/** MCP tools that take SQL text, such as execute_sql, apply_migration or a D1 query. */
const SQL_MCP_TOOL = /^mcp__.*(sql|query|migration|database|postgres|d1)/i;

/** Names the destructive statements in `text`; empty when there are none. */
export function destructiveSql(text) {
  const found = new Set();
  for (const [, object] of text.matchAll(/\bdrop\s+(table|schema|database)\b/gi)) found.add("DROP " + object.toUpperCase());
  if (/\balter\s+table\b[^;]*\bdrop\s+column\b/i.test(text)) found.add("DROP COLUMN");
  // An identifier must follow, so the shell's `truncate -s 0 file` is not SQL.
  if (/\btruncate\s+(table\s+)?(only\s+)?["`\w]/i.test(text)) found.add("TRUNCATE");
  for (const statement of text.split(";")) {
    const tails = statement.split(/\bdelete\s+from\b/i).slice(1);
    if (tails.some((tail) => !/\bwhere\b/i.test(tail))) found.add("DELETE without WHERE");
  }
  return [...found];
}

/** Text handed only to git or gh (commit messages, PR bodies) is prose, not SQL that runs. */
function isVersionControlOnly(command) {
  const parts = command.split(/&&|\|\||[;|&\n]/).map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((part) => /^(?:\w+=\S*\s+)*(?:git|gh)(?:\s|$)/.test(part));
}

function strings(value) {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

/** The PreToolUse answer for one tool call: an "ask" decision, or null to leave the normal flow alone. */
export function decide(call) {
  const tool = String(call?.tool_name ?? "");
  const input = call?.tool_input ?? {};
  let found = [];
  if (SHELL_TOOLS.has(tool)) {
    const command = String(input.command ?? "");
    if (!isVersionControlOnly(command)) found = destructiveSql(command);
  } else if (SQL_MCP_TOOL.test(tool)) {
    // Each parameter is its own statement, so a WHERE in one cannot excuse a DELETE in another.
    found = destructiveSql(strings(input).join(";\n"));
  }
  if (found.length === 0) return null;
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason:
        "Destructive SQL (" + found.join(", ") + ") is never auto-approved in this repository. Approve only a statement you have reviewed.",
    },
  };
}
