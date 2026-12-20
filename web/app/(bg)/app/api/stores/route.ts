import { userApi, noStore } from "@/lib/userApi";

const FIELDS = "id,name,city,chain_code,address,lat,lng";

/**
 * Stores to choose from: the nearest ones to a point (?lat=&lng=) or the ones in a city (?city=).
 * The point is used for this lookup only and is never stored.
 */
export async function GET(request: Request) {
  const { db, user } = await userApi();
  if (!user) return Response.json({ error: "Влез отново." }, { status: 401, headers: noStore });
  const params = new URL(request.url).searchParams;
  const failed = () => Response.json({ error: "Магазините не могат да се заредят." }, { status: 503, headers: noStore });

  if (params.has("lat") || params.has("lng")) {
    const lat = Number(params.get("lat")), lng = Number(params.get("lng"));
    if (!params.get("lat")?.trim() || !params.get("lng")?.trim() ||
        params.getAll("lat").length !== 1 || params.getAll("lng").length !== 1 ||
        !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return Response.json({ error: "Невалидно местоположение." }, { status: 400, headers: noStore });
    }
    const { data, error } = await db.rpc("nearest_stores", { p_lat: lat, p_lng: lng, p_limit: 30 });
    if (error) return failed();
    // Only shops a household would actually reach: within 25 km of the point.
    const near = ((data ?? []) as { distance_km: number }[]).filter((s) => Number(s.distance_km) <= 25);
    return Response.json({ stores: near }, { headers: noStore });
  }

  const city = (params.get("city") ?? "").trim().slice(0, 70).replace(/[%_,()]/g, "");
  if (city.length < 2) return Response.json({ stores: [] }, { headers: noStore });
  const { data, error } = await db.from("stores").select(FIELDS).ilike("city", `%${city}%`).eq("is_active", true).order("name").limit(60);
  return error ? failed() : Response.json({ stores: data }, { headers: noStore });
}
