import { backendHeaders } from "@/lib/backendHeaders";
import { noStore, sameOrigin, userApi } from "@/lib/userApi";
import { API_BASE_URL } from "@/lib/config";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Невалиден източник." }, { status: 403, headers: noStore });
  const { db, user } = await userApi();
  const { data: { session } } = await db.auth.getSession();
  if (!user || !session) return Response.json({ error: "Влез отново." }, { status: 401, headers: noStore });
  try {
    if (process.env.VERCEL_ENV === "preview") {
      const upstream = new URL(API_BASE_URL);
      if (!process.env.API_BASE_URL?.trim() || upstream.protocol !== "https:" ||
          upstream.hostname.replace(/\.$/, "") === "api.koshiyam.app") {
        return Response.json({ error: "Тестовата услуга за награди не е настроена." }, { status: 503, headers: noStore });
      }
    }
    const result = await fetch(`${API_BASE_URL}/api/plan/share-reward`, {
      method: "POST", headers: await backendHeaders(API_BASE_URL, session.access_token),
      cache: "no-store", signal: AbortSignal.timeout(15000), redirect: "error",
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
