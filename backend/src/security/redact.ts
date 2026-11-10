/** Defense in depth for provider/DB errors. No auth headers, DB passwords or API keys in logs. */
export function redactSecrets(value: string): string {
  return value
    // Provider HTTP error strings sometimes quote request/response headers verbatim.
    // Suppress the complete cookie header instead of trying to parse individual sessions.
    .replace(/\b((?:set-cookie|cookie|x-api-key)\s*:\s*)[^\r\n]+/gi, "$1[REDACTED]")
    .replace(/\b(postgres(?:ql)?:\/\/)[^\s"']+/gi, "$1[REDACTED]")
    .replace(/\bBearer\s+[^\s"',;}]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:sk-ant-|sb_secret_|whsec_|[sr]k_(?:live|test)_|gh[pousr]_)[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED JWT]")
    .replace(/((?:api[_-]?key|authorization|password|secret|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|session[_-]?token)\s*[=:]\s*)[^\s,;}]+/gi, "$1[REDACTED]");
}

export function redactContext(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[TRUNCATED]";
  if (typeof value === "string") return redactSecrets(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => redactContext(v, depth + 1));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).slice(0, 100)
    .map(([key, v]) => [key, /api.?key|authorization|password|secret|access.?token|refresh.?token|id.?token|session.?token|client.?secret|cookie|set.cookie|sentry.?dsn|^claim$|^token$|barcode.?value/i.test(key)
      ? "[REDACTED]" : redactContext(v, depth + 1)]));
  return value;
}

