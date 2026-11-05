/** Minimal client-side guard for a password-recovery email. The auth provider remains authoritative. */
export function normalizedResetEmail(value: string): string | null {
  const email = value.trim();
  if (email.length > 254 || email.includes("..") ||
      !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email)) return null;
  return email;
}
