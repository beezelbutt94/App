import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

const FIELDS = "id,name,city,chain_code,address,lat,lng";
const failure = (error: string, status: number) => Response.json({ error }, { status, headers: noStore });
const failed = () => failure("Магазините не могат да се заредят.", 503);
const invalid = () => failure("Невалидно местоположение. Потърси по град.", 400);

// Keep the caller's coordinates out of URLs. Round before sending to the
// database even if a client supplied a more precise fix than the web form.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return failure("Невалиден източник.", 403);
  const { db, user } = await userApi();
  if (!user) return failure("Влез отново.", 401);
  const point = await limitedJson(request).catch(() => null);
  if (!point || typeof point !== "object" || !("lat" in point) || !("lng" in point)) return invalid();
  const { lat, lng } = point;
  if (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180) return invalid();

  const { data, error } = await db.rpc("nearest_stores", {
    p_lat: Number(lat.toFixed(2)), p_lng: Number(lng.toFixed(2)), p_limit: 30,
  });
  if (error) return failed();
  const near = ((data ?? []) as { distance_km: number }[])
    .filter(s => Number.isFinite(s.distance_km) && s.distance_km >= 0 && s.distance_km <= 25);
  return Response.json({ stores: near }, { headers: noStore });
}

export async function GET(request: Request) {
  const { db, user } = await userApi();
  if (!user) return failure("Влез отново.", 401);
  const params = new URL(request.url).searchParams;
  if (params.has("lat") || params.has("lng")) return invalid();
  const city = (params.get("city") ?? "").trim().slice(0, 70).replace(/[%_,()]/g, "");
  if (city.length < 2) return Response.json({ stores: [] }, { headers: noStore });
  const page = params.get("page") ?? "0";
  if (!/^[0-9]{1,2}$/.test(page)) return failure("Невалидна страница.", 400);
  const offset = Number(page) * 60;
  // The last row signals whether another page exists. The ID breaks ties
  // between stores with the same name in the same city.
  const { data, error } = await db.from("stores").select(FIELDS).ilike("city", `%${city}%`)
    .eq("is_active", true).order("name").order("id").range(offset, offset + 60);
  if (error) return failed();
  const rows = data ?? [];
  const nextPage = rows.length > 60 && Number(page) < 99 ? Number(page) + 1 : null;
  return Response.json({ stores: rows.slice(0, 60), nextPage }, { headers: noStore });
}
