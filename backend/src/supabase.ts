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
}

/**
 * Resolve the Supabase user from the `Authorization: Bearer <access token>` header. The token is verified
 * locally (@supabase/server) against the project's signing keys from its JWKS URL, and must be issued by
 * this project for a signed-in user; no call to the auth server per request.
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
  return { id: data.userClaims.id, email: data.userClaims.email ?? null,
    ...(typeof data.jwtClaims?.session_id === "string" ? {sessionId: data.jwtClaims.session_id} : {}) };
}

/** Throw on a Supabase error, returning the data otherwise. */
export function must<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}
