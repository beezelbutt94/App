import { HttpError, handle } from "../../src/http.js";
import { requireUser } from "../../src/supabase.js";

// Older clients may still offer purchases. Never start a paid session.
export const POST = handle(async (request) => {
  await requireUser(request);
  throw new HttpError(410, "checkout_disabled", "All features are free. No subscription is required.");
});
