import { z } from "zod";
import { handle, json, readJson, HttpError } from "../../src/http.js";
import { db, requireUser } from "../../src/supabase.js";

const schema = z.object({ latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }).strict();

export const POST = handle(async (request: Request): Promise<Response> => {
  await requireUser(request);
  const { latitude, longitude } = await readJson(request, schema);
  const { data, error } = await db().rpc("match_nearest_store", { p_lat: latitude, p_lng: longitude });
  if (error) throw new Error(`Store match failed: ${error.message}`);
  const store = data?.[0];
  if (!store) throw new HttpError(404, "no_nearby_store", "No active store within 500 metres");
  return json({ store_id: store.store_id, internal_store_id: store.internal_store_id, name: store.store_name, distance_m: store.distance_m });
});
