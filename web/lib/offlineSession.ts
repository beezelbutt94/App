import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { activateOfflineUser, offlineBootstrapState, currentOfflineLease, invalidateOfflineLease, purgeOfflineCache, type OfflineLease } from "./offlineDb";

/** Local cache identity only. Access to server data still uses verified Auth/RLS. */
async function identity(): Promise<{ userId: string; sessionId: string } | null> {
  const db = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { session }, error } = await db.auth.getSession();
  if (error && error.status !== 401 && error.status !== 403) throw error;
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
  const {active:previous,revision} = await offlineBootstrapState();
  if (!active()) return null;
  const session = await identity().catch(async error => {
    if (active() && previous && previous.userId !== userId) await invalidateOfflineLease(previous);
    throw error;
  });
  if (!active()) return null;
  if (session?.userId !== userId) {
    // A stale mount from A must never revoke a new, valid session for B.
    if (previous && previous.sessionId !== session?.sessionId) await invalidateOfflineLease(previous);
    return null;
  }
  return activateOfflineUser(userId, session.sessionId, revision);
}

/** Also check routes without menus, cross-tab changes and return from the browser's back cache.
 * Do not trigger network work for guests without a snapshot or call Auth inside its event lock. */
export function watchOfflineIdentity() {
  let active = true;
  const db = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  async function reconcile() {
    if (!active || !navigator.onLine) return;
    const previous = await currentOfflineLease();
    if (!previous || !active) return;
    const session = await identity();
    if (active && (session?.userId !== previous.userId || session.sessionId !== previous.sessionId))
      await invalidateOfflineLease(previous);
  }
  const check = () => { void reconcile().catch(() => undefined); };
  const { data: { subscription } } = db.auth.onAuthStateChange(event => {
    if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "INITIAL_SESSION")
      setTimeout(check, 0);
  });
  window.addEventListener("pageshow", check);
  window.addEventListener("focus", check);
  window.addEventListener("online", check);
  return () => {
    active = false;
    subscription.unsubscribe();
    window.removeEventListener("pageshow", check);
    window.removeEventListener("focus", check);
    window.removeEventListener("online", check);
  };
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
