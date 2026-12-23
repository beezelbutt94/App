/**
 * The founder's service status tiles, from what the public endpoints and the dashboard API answered.
 * A missing or malformed answer reads as "unverified": the page never reports health it did not see.
 * КоШиЯм only makes recipes, so nothing here is about prices, shops or price collection.
 */
type Json = Record<string, unknown> | null;

export interface ServiceStatusInput {
  health: Json;
  version: Json;
  provider: Json;
  openErrors: number | null;
  openTickets: number | null;
}

export interface ServiceStatus {
  api: string;
  recipes: string;
  aiGateway: string;
  openErrors: string;
  openTickets: string;
  google: string;
  apkVersion: string;
}

const UNVERIFIED = "unverified";
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const count = (value: number | null) => (value === null || !Number.isFinite(value) || value < 0 ? UNVERIFIED : String(Math.trunc(value)));

export function serviceStatus(input: ServiceStatusInput): ServiceStatus {
  const health = record(input.health);
  const gateway = record(health.ai).gateway;
  const recipes = record(health.planner).library_recipes;
  const enabled = record(input.provider).enabled;
  const versionName = record(input.version).latest_version_name;
  return {
    api: health.ok === true ? "online" : health.ok === false ? "reports a problem" : UNVERIFIED,
    recipes: typeof recipes === "number" && Number.isFinite(recipes) && recipes >= 0 ? String(Math.trunc(recipes)) : UNVERIFIED,
    aiGateway: typeof gateway === "string" && gateway.trim() ? gateway.trim().slice(0, 40) : UNVERIFIED,
    openErrors: count(input.openErrors),
    openTickets: count(input.openTickets),
    google: enabled === true ? "enabled" : enabled === false ? "disabled" : UNVERIFIED,
    apkVersion: typeof versionName === "string" && /^\d{1,4}(?:\.\d{1,4}){0,3}$/.test(versionName) ? versionName : UNVERIFIED,
  };
}
