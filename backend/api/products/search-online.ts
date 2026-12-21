/**
 * POST /api/products/search-online
 *
 * "Check online" looked an item up on the shops' websites with its price. КоШиЯм plans recipes only, so the search
 * is retired. The published Android app (1.4.0 and older) still has the button: it is told the feature is gone and
 * shows its own "not available" text. Remove this file once no such version is in use.
 */
import { HttpError, handle } from "../../src/http.js";
import { requireUser } from "../../src/supabase.js";

export const POST = handle(async (request) => {
  await requireUser(request);
  throw new HttpError(410, "search_retired", "Product search is no longer available.");
});
