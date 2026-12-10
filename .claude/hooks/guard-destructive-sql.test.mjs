// Run with: node --test .claude/hooks/guard-destructive-sql.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decide, destructiveSql } from "./sql-guard.mjs";

const HOOK = fileURLToPath(new URL("./guard-destructive-sql.mjs", import.meta.url));
const bash = (command) => decide({ tool_name: "Bash", tool_input: { command } });
const asks = (decision) => decision?.hookSpecificOutput?.permissionDecision === "ask";
const runHook = (input) => spawnSync(process.execPath, [HOOK], { input, encoding: "utf8" });

test("finds DROP TABLE, SCHEMA and DATABASE in any letter case", () => {
  assert.deepEqual(destructiveSql("drop table if exists prices"), ["DROP TABLE"]);
  assert.deepEqual(destructiveSql("DROP SCHEMA app CASCADE"), ["DROP SCHEMA"]);
  assert.deepEqual(destructiveSql("Drop Database koshiyam"), ["DROP DATABASE"]);
});

test("finds a dropped column", () => {
  assert.deepEqual(destructiveSql("ALTER TABLE menus DROP COLUMN notes"), ["DROP COLUMN"]);
});

test("finds TRUNCATE of a table but not the shell truncate command", () => {
  assert.deepEqual(destructiveSql("TRUNCATE prices"), ["TRUNCATE"]);
  assert.deepEqual(destructiveSql('truncate table only "prices"'), ["TRUNCATE"]);
  assert.deepEqual(destructiveSql("truncate -s 0 app.log"), []);
});

test("finds DELETE FROM only when the statement has no WHERE", () => {
  assert.deepEqual(destructiveSql("DELETE FROM menus"), ["DELETE without WHERE"]);
  assert.deepEqual(destructiveSql("DELETE FROM menus WHERE id = 1"), []);
  assert.deepEqual(destructiveSql("delete from menus\nwhere id = 1;"), []);
  assert.deepEqual(destructiveSql("DELETE FROM a WHERE id = 1; DELETE FROM b"), ["DELETE without WHERE"]);
});

test("finds a bare DELETE even when a later DELETE has a WHERE", () => {
  const commands = 'psql -c "DELETE FROM a" && psql -c "DELETE FROM b WHERE id = 1"';
  assert.deepEqual(destructiveSql(commands), ["DELETE without WHERE"]);
});

test("reports nothing for ordinary SQL", () => {
  assert.deepEqual(destructiveSql("SELECT * FROM prices WHERE chain = 'lidl'"), []);
  assert.deepEqual(destructiveSql("UPDATE menus SET title = 'x' WHERE id = 1"), []);
});

test("asks before a shell command that runs destructive SQL", () => {
  const decision = bash('psql "$DATABASE_URL" -c "TRUNCATE TABLE prices"');
  assert.equal(asks(decision), true);
  assert.match(decision.hookSpecificOutput.permissionDecisionReason, /TRUNCATE/);
});

test("asks when destructive SQL follows an allowed command", () => {
  assert.equal(asks(bash('git status && psql -c "DROP TABLE prices"')), true);
});

test("stays silent for git and gh commands whose text only mentions SQL", () => {
  assert.equal(bash('git commit -m "Drop table of contents and truncate long titles"'), null);
  assert.equal(bash("gh api repos/o/r/issues/1/comments -f body='DELETE FROM is blocked'"), null);
});

test("stays silent for ordinary commands", () => {
  assert.equal(bash("npm test"), null);
  assert.equal(bash("pytest scrapers/tests -q"), null);
});

test("covers PowerShell the same way as Bash", () => {
  assert.equal(asks(decide({ tool_name: "PowerShell", tool_input: { command: 'psql -c "DROP TABLE prices"' } })), true);
});

test("asks before an MCP SQL tool runs destructive SQL", () => {
  const call = { tool_name: "mcp__Supabase__execute_sql", tool_input: { project_id: "p", query: "delete from prices" } };
  assert.equal(asks(decide(call)), true);
});

test("does not let a WHERE in another parameter excuse a bare DELETE", () => {
  const call = { tool_name: "mcp__Supabase__apply_migration", tool_input: { name: "where clause cleanup", query: "DELETE FROM prices" } };
  assert.equal(asks(decide(call)), true);
});

test("stays silent for safe SQL on an MCP SQL tool", () => {
  assert.equal(decide({ tool_name: "mcp__Supabase__execute_sql", tool_input: { query: "select count(*) from prices" } }), null);
});

test("stays silent for MCP tools that do not execute SQL", () => {
  assert.equal(decide({ tool_name: "mcp__Vercel__reply_to_toolbar_thread", tool_input: { text: "we should drop table x" } }), null);
});

test("the hook prints an ask decision for destructive input", () => {
  const result = runHook(JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: 'psql -c "DROP TABLE prices"' } }));
  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(output.hookEventName, "PreToolUse");
  assert.equal(output.permissionDecision, "ask");
  assert.match(output.permissionDecisionReason, /DROP TABLE/);
});

test("the hook is silent and succeeds for safe input", () => {
  const result = runHook(JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "npm test" } }));
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
});

test("the hook is silent and succeeds for unreadable input", () => {
  const result = runHook("not json");
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
});
