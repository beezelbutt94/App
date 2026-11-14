import { noStore, sameOrigin, userApi } from "@/lib/userApi";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Невалиден източник." }, { status: 403, headers: noStore });
  const { db, user } = await userApi();
  const { data: { session } } = await db.auth.getSession();
  if (!user || !session) return Response.json({ error: "Влез отново." }, { status: 401, headers: noStore });
  try {
    const result = await fetch("https://api.koshiyam.app/api/plan/share-reward", {
      method: "POST", headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    if (result.ok) {
      const { available } = await result.json();
      if (typeof available === "boolean") return Response.json({ available }, { headers: noStore });
    }
  } catch {
    // A retry in the same month reuses the existing claim.
  }
  return Response.json({ error: "Наградата не може да се зареди. Опитай отново." }, { status: 503, headers: noStore });
}
