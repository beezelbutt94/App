import { HttpError } from "./http.js";
import { requireUser } from "./supabase.js";

/**
 * Never enable before the catalog SQL migrations and published recipes have
 * passed review. The default environment intentionally returns 503.
 */
export async function requireCatalogRead(request: Request): Promise<void> {
  if (process.env.RECIPE_CATALOG_READ_API !== "enabled") {
    throw new HttpError(503, "catalog_unavailable", "The verified recipe catalogue is not yet available");
  }
  await requireUser(request); // checks the active, non-revoked Supabase session
}
