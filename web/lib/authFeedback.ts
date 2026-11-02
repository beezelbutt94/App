/** Stable, user-facing auth messages. Never show raw OAuth URLs, tokens, or provider details. */
export type LoginIssue = "provider_disabled" | "expired_link" | "rate_limited" | "invalid_credentials" | "login_failed";

export function classifyAuthFailure(message: string, fallback: LoginIssue = "login_failed"): LoginIssue {
  const normalized = message.toLowerCase();
  if (normalized.includes("provider is not enabled") || normalized.includes("provider_disabled") || normalized.includes("unsupported provider"))
    return "provider_disabled";
  if (normalized.includes("expired") || normalized.includes("invalid_grant") || normalized.includes("otp_expired") || normalized.includes("token_not_found"))
    return "expired_link";
  if (normalized.includes("rate limit") || normalized.includes("over_email_send_rate_limit") || normalized.includes("429"))
    return "rate_limited";
  if (normalized.includes("invalid login credentials") || normalized.includes("invalid_credentials"))
    return "invalid_credentials";
  return fallback;
}

export function authIssueMessage(issue: LoginIssue): string {
  switch (issue) {
    case "provider_disabled": return "Google login is not enabled for KoShiYam yet. Use your existing email and password, or contact the administrator.";
    case "expired_link": return "This email link has expired or was already used. Sign in with your password instead.";
    case "rate_limited": return "Supabase has temporarily limited sign-in emails. Please use email and password instead of requesting another link.";
    case "invalid_credentials": return "Incorrect email or password. Check your details and try again.";
    default: return "Sign-in failed. Please try email and password, or contact support.";
  }
}

export function queryLoginIssue(value: string | null): LoginIssue | null {
  if (value === "provider_disabled" || value === "expired_link" || value === "rate_limited" ||
      value === "invalid_credentials" || value === "login_failed") return value;
  return value ? "login_failed" : null;
}
