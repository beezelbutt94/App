/**
 * POST /api/products/promotions
 *
 * КоШиЯм plans recipes only and serves no shop prices. The published Android app (1.4.0 and older) still asks once a
 * day for the offers of the household's shops: it is answered with an empty list, which also clears the offers that
 * app stored earlier. Remove this file once no such version is in use.
 */
import { handle, json } from "../../src/http.js";
import { requireUser } from "../../src/supabase.js";

const sofiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());

export const POST = handle(async (request) => {
  await requireUser(request);
  return json({ items: [], as_of: sofiaToday() });
});
