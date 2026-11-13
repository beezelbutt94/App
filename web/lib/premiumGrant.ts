export type PremiumCommand = {
  operation: "grant" | "revoke";
  email: string;
  days: number | null;
  reason: string;
};

/** Validation is repeated by the owner-only database RPC; form data never carries an access grant. */
export function parsePremiumCommand(input: {
  operation: unknown; email: unknown; days: unknown; reason: unknown;
}): PremiumCommand {
  if (input.operation !== "grant" && input.operation !== "revoke")
    throw new Error("Unsupported operation");
  if (typeof input.email !== "string") throw new Error("Invalid email");
  const email = input.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$/.test(email))
    throw new Error("Invalid email");
  if (typeof input.reason !== "string") throw new Error("Reason required");
  const reason = input.reason.trim();
  if (reason.length < 10 || reason.length > 240)
    throw new Error("Invalid reason length");
  const operation = input.operation;
  if (operation === "revoke") return { operation, email, days: null, reason };
  if (typeof input.days !== "string" || !/^[1-9][0-9]{0,2}$/.test(input.days))
    throw new Error("Invalid duration");
  const days = Number(input.days);
  if (!Number.isSafeInteger(days) || days > 365)
    throw new Error("Duration must be 1–365 days");
  return { operation, email, days, reason };
}
