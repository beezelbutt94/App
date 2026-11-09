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

export function authIssueMessage(issue: LoginIssue, lang: "bg" | "en" = "bg"): string {
  if (lang === "en") {
    switch (issue) {
      case "provider_disabled": return "Google sign-in is not currently available. Use email and password or contact support.";
      case "expired_link": return "The link has expired or has already been used. Request a new link or log in with a password.";
      case "rate_limited": return "Email requests are temporarily limited. Please try again later or log in with your password.";
      case "invalid_credentials": return "Invalid email or password. Check your details and try again.";
      default: return "Sign-in failed. Try again or use email and password.";
    }
  }
  switch (issue) {
    case "provider_disabled": return "Входът с Google все още не е активиран за КоШиЯм. Използвай имейл и парола или се свържи с администратора.";
    case "expired_link": return "Линкът е изтекъл или вече е използван. Поискай нов линк или влез с парола.";
    case "rate_limited": return "Заявките за имейл са временно ограничени. Опитай отново по-късно или влез с парола.";
    case "invalid_credentials": return "Невалиден имейл или парола. Провери данните и опитай отново.";
    default: return "Неуспешен вход. Опитай отново или използвай имейл и парола.";
  }
}

export function queryLoginIssue(value: string | null): LoginIssue | null {
  if (value === "provider_disabled" || value === "expired_link" || value === "rate_limited" ||
      value === "invalid_credentials" || value === "login_failed") return value;
  return value ? "login_failed" : null;
}
