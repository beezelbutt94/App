import { fromSupabaseUrl } from "@supabase/server";
import { verifyAuth } from "@supabase/server/core";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.js";
import { HttpError } from "./http.js";

let admin: SupabaseClient | undefined;

/** Admin client (secret key): bypasses RLS, server-side only. */
export function db(): SupabaseClient {
  if (!admin) {
    const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY } = env();
    admin = createClient(SUPABASE_URL, (SUPABASE_SECRET_KEY ?? SUPABASE_SERVICE_ROLE_KEY)!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** Isolated Auth client: signup may change its session, so never use the shared RLS-bypassing client. */
export function signupAuth() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = env();
  // Public RLS-protected anon key already shipped by this project's Android app and website.
  // A different project must supply its own public key; never fall back to an administrative credential.
  const publicKey = SUPABASE_ANON_KEY ?? (SUPABASE_URL.replace(/\/$/, "") === "https://vrmcostsvticqtyqycky.supabase.co"
    ? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybWNvc3RzdnRpY3F0eXF5Y2t5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwNjEzNjIsImV4cCI6MjEwODYzNzM2Mn0.-uyD6cL7unxzS75QtJITX2jplpo38gKE-5QrZipHf4w"
    : undefined);
  if (!publicKey) throw new Error("SUPABASE_ANON_KEY is required for signup on this project");
  return createClient(SUPABASE_URL, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth;
}

export interface AuthUser {
  id: string;
  email: string | null;
  sessionId?: string;
  /** Supabase-issued JWT assurance claim; never read from user metadata. */
  aal?: string | null;
}

/**
 * Resolve the Supabase user from the `Authorization: Bearer <access token>` header. The token is verified
 * locally (@supabase/server) against the project's signing keys from its JWKS URL, and must be issued by
 * this project for a signed-in user. The service-only session lookup then checks revocation, so a
 * signed-out/deleted session cannot keep using privileged API endpoints until its JWT expires.
 */
export async function requireUser(request: Request): Promise<AuthUser> {
  if (!/^Bearer \S+/.test(request.headers.get("authorization") ?? "")) {
    throw new HttpError(401, "unauthenticated", "Sign in first");
  }
  const { SUPABASE_URL } = env();
  const { data, error } = await verifyAuth(request, {
    auth: "user",
    audience: "authenticated",
    issuer: fromSupabaseUrl(SUPABASE_URL),
  });
  if (error || !data?.userClaims) throw new HttpError(401, "unauthenticated", "Session expired, sign in again");
  const sessionId = data.jwtClaims?.session_id;
  if (typeof sessionId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionId)) {
    throw new HttpError(401, "unauthenticated", "Session expired, sign in again");
  }
  let live: boolean;
  try {
    // This existing RPC binds the session to this verified user; it returns no session data and
    // cannot be invoked by public/mobile clients. Do not cache positive results across requests.
    const result = await db().rpc("board_dashboard_session_live", { p_user_id: data.userClaims.id, p_session_id: sessionId });
    if (result.error) throw result.error;
    live = result.data === true;
  } catch {
    throw new HttpError(503, "auth_unavailable", "Session validation is temporarily unavailable");
  }
  if (!live) throw new HttpError(401, "unauthenticated", "Session expired, sign in again");
  const aal = typeof data.jwtClaims?.aal === "string" ? data.jwtClaims.aal : null;
  return { id: data.userClaims.id, email: data.userClaims.email ?? null, sessionId, ...(aal ? { aal } : {}) };
}

/** Throw on a Supabase error, returning the data otherwise. */
export function must<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}
