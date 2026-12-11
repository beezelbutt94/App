import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

export async function POST(request: Request) {
  const reply = (status: number, saved = false) => Response.json({ saved }, { status, headers: noStore });
  if (process.env.FAMILY_PACK_PILOT !== "enabled") return reply(404);
  if (!sameOrigin(request)) return reply(403);

  let body: unknown;
  try {
    body = await limitedJson(request);
  } catch {
    return reply(400);
  }
  if (!body || typeof body !== "object" || !("consent" in body) || body.consent !== true) return reply(400);

  try {
    const { db, user } = await userApi();
    if (!user?.email || !user.email_confirmed_at) return reply(401);
    const { error } = await db.from("family_pack_interest").insert({ user_id: user.id, contact_requested: true });
    return error && error.code !== "23505" ? reply(503) : reply(200, true);
  } catch {
    return reply(503);
  }
}
