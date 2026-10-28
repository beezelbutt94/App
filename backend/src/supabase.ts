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

export interface AuthUser {
  id: string;
  email: string | null;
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
  return { id: data.userClaims.id, email: data.userClaims.email ?? null };
}

/** Throw on a Supabase error, returning the data otherwise. */
export function must<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}
