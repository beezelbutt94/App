import { ZodError, type ZodType } from "zod";
import { aiUnavailable } from "./ai/client.js";
import { reportError } from "./observability.js";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

// Most endpoints accept small typed command objects. A bounded read prevents malformed or
// intentionally huge requests from consuming unbounded memory before Zod can validate them.
export const MAX_JSON_BODY_BYTES = 64 * 1024;

export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const declared = request.headers.get("content-length");
  if (declared !== null && /^\\d+$/.test(declared) && Number(declared) > MAX_JSON_BODY_BYTES) {
    throw new HttpError(413, "payload_too_large", "Request body is too large");
  }

  let raw: unknown;
  const stream = request.body;
  if (!stream) throw new HttpError(400, "invalid_json", "Request body must be JSON");
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_JSON_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413, "payload_too_large", "Request body is too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    raw = JSON.parse(text);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "invalid_json", "Request body must be JSON");
  } finally {
    reader.releaseLock();
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_request", "Request body failed validation", parsed.error.issues);
  }
  return parsed.data;
}

/** Wrap a handler so every failure becomes a structured JSON error and nothing leaks a stack trace. */
export function handle(fn: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await fn(request);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: { code: err.code, message: err.message, details: err.details } }, err.status);
      }
      if (err instanceof ZodError) {
        return json({ error: { code: "invalid_request", message: "Validation failed", details: err.issues } }, 400);
      }
      await reportError(err, { route: new URL(request.url).pathname });
      if (aiUnavailable(err)) {
        return json({ error: { code: "ai_unavailable", message: "The menu service is temporarily unavailable." } }, 503);
      }
      return json({ error: { code: "internal", message: "Something went wrong. Please try again." } }, 500);
    }
  };
}
