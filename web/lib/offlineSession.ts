import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { activateOfflineUser, discardOtherOfflineUser, purgeOfflineCache, type OfflineLease } from "./offlineDb";

/** Local cache identity only. Access to server data still uses verified Auth/RLS. */
async function identity(): Promise<{ userId: string; sessionId: string } | null> {
  const db = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { session } } = await db.auth.getSession();
  if (!session) return null;
  const encoded = session.access_token.split(".")[1];
  if (!encoded) return null;
  const claims = JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/"))) as { session_id?: unknown; exp?: unknown };
  if (typeof claims.session_id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(claims.session_id) ||
      typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp * 1000 <= Date.now()) return null;
  return { userId: session.user.id, sessionId: claims.session_id };
}

/** Mounts on authenticated pages activate before fetching, including an account with no menu. */
export async function offlineSessionLease(userId: string, active: () => boolean): Promise<OfflineLease | null> {
  if (!active()) return null;
  await discardOtherOfflineUser(userId);
  if (!active()) return null;
  const session = await identity();
  if (!active() || session?.userId !== userId) return null;
  return activateOfflineUser(userId, session.sessionId);
}

/** Bounded best effort: storage denial or an unavailable Auth refresh must not prevent sign-out. */
export async function clearPrivateOfflineSession(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const session = await Promise.race([
    identity().catch(() => null),
    new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1500); }),
  ]).finally(() => clearTimeout(timer));
  await purgeOfflineCache(session?.sessionId);
}
