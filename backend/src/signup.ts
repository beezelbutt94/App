/**
 * Account creation through the API. Supabase's built-in mail sender allows about two e-mails an hour, so
 * sign-ups that wait for a confirmation e-mail mostly never complete. Accounts are created confirmed and the
 * app signs in straight away; abuse is held back per address (hashed, never stored in clear).
 */
import { createHash } from "node:crypto";
import { HttpError } from "./http.js";
import { db, must } from "./supabase.js";

/** Same rules as the app's PasswordPolicy: 8+ characters, lower and upper case, a digit and a symbol. */
export function isStrongPassword(password: string): boolean {
  return password.length >= 8 && password.length <= 72 &&
    /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password) && /\p{Nd}/u.test(password) &&
    /[^\p{L}\p{N}\s]/u.test(password);
}

export const SIGNUPS_PER_ADDRESS_PER_HOUR = 5;
export const SIGNUPS_PER_HOUR = 200;

export function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export const hashAddress = (address: string) => createHash("sha256").update(`koshiyam-signup:${address}`).digest("hex");

/** Throws 429 when this address (or everyone together) has created too many accounts in the last hour. */
export async function checkSignupRate(address: string): Promise<void> {
  const ipHash = hashAddress(address);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const [mine, all] = await Promise.all([
    db().from("signup_attempts").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since),
    db().from("signup_attempts").select("id", { count: "exact", head: true }).gte("created_at", since),
  ]);
  if (mine.error || all.error) throw new Error(`signup rate check: ${(mine.error ?? all.error)!.message}`);
  if ((mine.count ?? 0) >= SIGNUPS_PER_ADDRESS_PER_HOUR || (all.count ?? 0) >= SIGNUPS_PER_HOUR) {
    throw new HttpError(429, "rate_limited", "Too many sign-ups. Try again in an hour.");
  }
  must(await db().from("signup_attempts").insert({ ip_hash: ipHash }), "record signup attempt");
}

export interface NewAccount {
  email: string;
  password: string;
  locale: "bg" | "en";
  termsVersion?: string;
}

/**
 * Creates a confirmed account. An e-mail whose earlier sign-up never got confirmed (its e-mail never arrived)
 * is completed with the new password, since nobody could ever sign in to it; a confirmed one is refused.
 */
export async function createAccount(a: NewAccount): Promise<"created" | "completed"> {
  const metadata = { locale: a.locale, terms_version: a.termsVersion };
  const created = await db().auth.admin.createUser({ email: a.email, password: a.password, email_confirm: true, user_metadata: metadata });
  if (!created.error) return "created";
  const exists = created.error.code === "email_exists" || /already (been )?registered/i.test(created.error.message);
  if (!exists) {
    if (created.error.code === "weak_password") throw new HttpError(422, "weak_password", created.error.message);
    if (created.error.code === "email_address_invalid") throw new HttpError(422, "invalid_email", created.error.message);
    throw new Error(`create user: ${created.error.code ?? ""} ${created.error.message}`);
  }
  const rows = must(await db().rpc("auth_user_state", { p_email: a.email }), "user state") as
    { id: string; confirmed: boolean; signed_in: boolean }[];
  const user = rows[0];
  if (!user || user.confirmed || user.signed_in) {
    throw new HttpError(409, "already_registered", "This e-mail already has an account. Sign in instead.");
  }
  const { error } = await db().auth.admin.updateUserById(user.id, { password: a.password, email_confirm: true, user_metadata: metadata });
  if (error) throw new Error(`complete pending sign-up: ${error.message}`);
  return "completed";
}
