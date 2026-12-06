import { browserLinkEnabled } from "@/lib/browserLinkGate";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

const reply = (data: object, status = 200) => Response.json(data, { status, headers: noStore });
const reject = (status: number) => reply({ phase: "denied" }, status);
const matches = (pattern: RegExp, v: unknown) => typeof v === "string" && pattern.test(v);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const qr = /^[a-f0-9]{32}$/;
const pin = /^[0-9]{6}$/;

export async function POST(request: Request) {
  if (!browserLinkEnabled()) return reject(404);
  if (!sameOrigin(request)) return reject(403);
  const body = await limitedJson(request).catch(() => null);
  if (!body || typeof body !== "object" || Object.keys(body).some(k => !["op", "ticket", "code"].includes(k))) return reject(400);
  const { op, ticket, code } = body as Record<string, unknown>;
  if (typeof op !== "string" || !["status", "create", "confirm", "claim", "cancel"].includes(op)
      || (op === "confirm" || op === "cancel" ? !matches(uuid, ticket) : ticket !== undefined)
      || (op === "confirm" ? !matches(pin, code) : op === "claim" ? !matches(qr, code) : code !== undefined)) return reject(400);
  try {
    const { db, user } = await userApi();
    if (!user?.email_confirmed_at || user.is_anonymous) return reject(401);
    const { data, error } = await db.rpc("qa_browser_link", { op, ticket: ticket ?? null, value_in: code ?? null });
    if (error || !data) return reject(503);
    if (data.phase === "denied") return reject(409);
    if (data.phase === "closed" && (op === "status" || op === "cancel")) return reply({ phase: "closed" });
    if (!["pending", "claimed", "linked"].includes(data.phase) || !matches(uuid, data.ticket)
        || !["issuer", "receiver", "other"].includes(data.side)
        || typeof data.expires !== "string" || !Number.isFinite(Date.parse(data.expires))) return reject(503);
    const result = { phase: data.phase, ticket: data.ticket, expires: new Date(data.expires).toISOString(), side: data.side };
    if (op === "create" && data.phase === "pending" && data.side === "issuer" && matches(qr, data.code)
        || op === "claim" && data.phase === "claimed" && data.side === "receiver" && matches(pin, data.code)) {
      return reply({ ...result, code: data.code });
    }
    if (op === "status" || op === "confirm" && data.phase === "linked" && data.side === "issuer") return reply(result);
    return reject(503);
  } catch {
    return reject(503);
  }
}
