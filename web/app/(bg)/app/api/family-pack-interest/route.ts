import { familyPackEnabled } from "@/lib/familyPack";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";

export async function POST(request: Request) {
  const reply = (status: number, saved = false) => Response.json({ saved }, { status, headers: noStore });
  if (!familyPackEnabled()) return reply(404);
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
    // A uniqueness conflict may also mean an earlier request was withdrawn.
    // Never claim it has become active again.
    if (error?.code === "23505") return Response.json({ unchanged: true }, { headers: noStore });
    if (error?.code === "42501") return reply(403);
    return error ? reply(503) : reply(200, true);
  } catch {
    return reply(503);
  }
}

export async function GET() {
  const result = (operator: boolean) => Response.json({ operator }, { headers: noStore });
  if (!familyPackEnabled()) return result(false);
  try {
    const { user, db } = await userApi();
    if (!user?.email_confirmed_at) return result(false);
    const { data, error } = await db.rpc("can_operate_family_pack");
    return result(!error && data === true);
  } catch {
    return result(false);
  }
}
