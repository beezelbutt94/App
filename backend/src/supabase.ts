import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.js";
import { HttpError } from "./http.js";

let admin: SupabaseClient | undefined;

/** Service-role client: bypasses RLS, server-side only. */
export function db(): SupabaseClient {
  if (!admin) {
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = env();
    admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

/** Resolve the Supabase user from the `Authorization: Bearer <access token>` header. */
export async function requireUser(request: Request): Promise<AuthUser> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "unauthenticated", "Sign in first");
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "unauthenticated", "Session expired, sign in again");
  return { id: data.user.id, email: data.user.email ?? null };
}

/** Throw on a Supabase error, returning the data otherwise. */
export function must<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}
