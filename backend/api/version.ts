/** GET /api/version — public; the app's update check (see src/version.ts). */
import { json } from "../src/http.js";
import { currentVersionPolicy } from "../src/version.js";

export async function GET(): Promise<Response> {
  return json(await currentVersionPolicy(), 200, { "cache-control": "public, max-age=300" });
}
