/** A successful signup response does not attest that an email was sent.
 * Supabase can deliberately return success for an existing confirmed account.
 * Do not inspect identities or expose whether an address is registered.
 */
export function signupOutcome(
  session: unknown,
  error: { code?: string; message: string } | null,
): "authenticated" | "accepted" | "failed" {
  if (error) {
    return error.code === "user_already_exists" || error.code === "email_exists"
      ? "accepted" : "failed";
  }
  return session ? "authenticated" : "accepted";
}
