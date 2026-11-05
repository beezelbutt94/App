/** Non-secret markers aid auditing; staff access is ALWAYS a verified active server-side grant plus MFA.
 * Never grant authority from a marker, a URL, email, or user-editable metadata.
 */
export const STAFF_ROLES = ["owner", "administrator", "moderator", "support", "analyst"] as const;
export type StaffRole = typeof STAFF_ROLES[number];

export const STAFF_CAPABILITIES = [
  "dashboard.read", "users.read", "catalog.review", "recipes.review", "community.moderate",
  "tickets.manage", "prices.read", "scrapers.read", "scrapers.manage",
  "billing.read", "billing.grant", "staff.manage", "platform.shutdown", "platform.restore",
] as const;
export type StaffCapability = typeof STAFF_CAPABILITIES[number];

const assignable: Record<Exclude<StaffRole, "owner">, readonly StaffCapability[]> = {
  administrator: [
    "dashboard.read", "users.read", "catalog.review", "recipes.review",
    "community.moderate", "tickets.manage", "prices.read", "scrapers.read",
    "scrapers.manage", "billing.read",
  ],
  moderator: ["dashboard.read", "community.moderate", "tickets.manage"],
  support: ["dashboard.read", "users.read", "tickets.manage"],
  analyst: ["dashboard.read", "prices.read", "scrapers.read", "billing.read"],
};

export interface StaffGrant {
  role: StaffRole;
  marker: string;
  active: boolean;
  permissions: StaffCapability[];
  aal: "aal1" | "aal2" | string | null;
}
export const isStaffMarker = (value: unknown): value is string =>
  typeof value === "string" && /^KYM-(?:OWN|STAFF)-[0-9A-F]{16}$/.test(value);

export function canStaff(grant: StaffGrant | null | undefined, capability: StaffCapability): boolean {
  if (!grant || !grant.active || grant.aal !== "aal2" || !isStaffMarker(grant.marker)) return false;
  if (grant.role === "owner") return true;
  const allowed = assignable[grant.role];
  return !!allowed && allowed.includes(capability) && Array.isArray(grant.permissions)
    && grant.permissions.includes(capability);
}

export function canDelegate(role: StaffRole, requested: readonly string[]): boolean {
  if (role === "owner" || requested.length > STAFF_CAPABILITIES.length ||
      new Set(requested).size !== requested.length) return false;
  const allowed = assignable[role];
  return !!allowed && requested.every(capability =>
    allowed.includes(capability as StaffCapability));
}
