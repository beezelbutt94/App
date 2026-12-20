import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";
import { parseCheckBatch } from "@/lib/shoppingSync";

/**
 * Applies grocery ticks made on the shopping screen, including ones queued while offline.
 * Signed-in session only: row level security limits the update to the caller's own and household lists, and the
 * `authenticated` role may change no column except `checked`. One request carries up to 100 ticks and costs at
 * most two statements, whatever the batch size.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Невалиден източник." }, { status: 403, headers: noStore });
  const { db, user } = await userApi();
  if (!user) return Response.json({ error: "Влез отново." }, { status: 401, headers: noStore });

  const owner = request.headers.get("x-koshiyam-user");
  if (owner !== null && owner !== user.id) {
    return Response.json({ error: "Профилът е сменен. Презареди списъка." }, { status: 409, headers: noStore });
  }

  let body: unknown;
  try { body = await limitedJson(request); }
  catch { return Response.json({ error: "Невалидна заявка." }, { status: 400, headers: noStore }); }
  const parsed = parseCheckBatch(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400, headers: noStore });

  const updated: string[] = [];
  for (const checked of [true, false]) {
    const ids = parsed.changes.filter((c) => c.checked === checked).map((c) => c.id);
    if (!ids.length) continue;
    const { data, error } = await db.from("grocery_items").update({ checked }).in("id", ids).select("id");
    if (error) return Response.json({ error: "Списъкът временно не може да се обнови." }, { status: 503, headers: noStore });
    for (const row of data ?? []) updated.push(row.id as string);
  }
  return Response.json({ updated }, { headers: noStore });
}
