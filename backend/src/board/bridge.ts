import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "../http.js";

/** Server-to-server capability in addition to verified JWT + live DB administrator grant. */
export function verifyBoardBridge(request: Request, body: string, now = Date.now()): string {
  const key = process.env.BOARD_BRIDGE_SECRET?.trim();
  if (!key || key.length < 32) throw new HttpError(503, "board_unavailable", "Administrator bridge is not configured");
  const stamp = request.headers.get("x-board-time") ?? "";
  const nonce = request.headers.get("x-board-nonce") ?? "";
  const signature = request.headers.get("x-board-signature") ?? "";
  if (!/^\d{13}$/.test(stamp) || Math.abs(now - Number(stamp)) > 60_000 ||
    !/^[a-f0-9-]{36}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature))
    throw new HttpError(403, "board_channel_required", "Administrator server channel required");
  const url = new URL(request.url);
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const canonical = [request.method, url.pathname + url.search, stamp, nonce,
    hash(request.headers.get("authorization") ?? ""), hash(body)].join("\n");
  const expected = createHmac("sha256", key).update(canonical).digest();
  if (!timingSafeEqual(Buffer.from(signature, "hex"), expected))
    throw new HttpError(403, "board_channel_required", "Administrator server channel required");
  return nonce;
}
