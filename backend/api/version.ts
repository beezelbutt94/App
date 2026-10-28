/** GET /api/version — public; the app's forced-update check (see src/version.ts). */
import { json } from "../src/http.js";
import { versionPolicy } from "../src/version.js";

export function GET(): Response {
  return json(versionPolicy(), 200, { "cache-control": "public, max-age=300" });
}
