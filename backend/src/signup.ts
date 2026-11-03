/** Account creation through Supabase's confirmation flow. Email ownership is required before sign-in. */
import { createHash } from "node:crypto";
import { HttpError } from "./http.js";
import { db, must, signupAuth } from "./supabase.js";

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

/** Never administratively confirm or replace a pending account's password. Do not disclose account existence. */
export async function createAccount(a: NewAccount): Promise<"confirmation_required"> {
  const { error } = await signupAuth().signUp({
    email: a.email, password: a.password,
    options: { emailRedirectTo: "koshiyam://auth", data: { locale: a.locale, terms_version: a.termsVersion } },
  });
  if (!error || error.code === "email_exists" || error.code === "user_already_exists") return "confirmation_required";
  if (error.code === "weak_password") throw new HttpError(422, "weak_password", "Choose a stronger password.");
  if (error.code === "email_address_invalid") throw new HttpError(422, "invalid_email", "Enter a valid email address.");
  if (error.status === 429) throw new HttpError(429, "rate_limited", "Too many sign-ups. Try again later.");
  throw new HttpError(503, "signup_unavailable", "Registration is temporarily unavailable. Please try again later.");
}
