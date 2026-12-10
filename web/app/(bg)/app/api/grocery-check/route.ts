import { needsPurchaseReview } from "@/lib/savedPurchases";
import { limitedJson, noStore, sameOrigin, userApi } from "@/lib/userApi";
import { parseCheckBatch } from "@/lib/shoppingSync";

/**
 * Applies grocery ticks made on the shopping screen, including ones queued while offline.
 * Signed-in session only: row level security limits the update to the caller's own and household lists, and the
 * `authenticated` role may change no column except `checked`. One request carries up to 100 ticks and costs at
 * most one screening read and two writes, whatever the batch size.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Невалиден източник." }, { status: 403, headers: noStore });
  const { db, user } = await userApi();
  if (!user) return Response.json({ error: "Влез отново." }, { status: 401, headers: noStore });

  let body: unknown;
  try { body = await limitedJson(request); }
  catch { return Response.json({ error: "Невалидна заявка." }, { status: 400, headers: noStore }); }
  if (!body || typeof body !== "object" || !("expectedUser" in body) || body.expectedUser !== user.id)
    return Response.json({ error: "Активният профил е променен." }, {status: 409, headers: noStore});
  const parsed = parseCheckBatch(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400, headers: noStore });

  const updated: string[] = [];
  for (const checked of [true, false]) {
    let ids = parsed.changes.filter((c) => c.checked === checked).map((c) => c.id);
    if (!ids.length) continue;
    // Older tabs and migrated offline queues have not seen the current warning.
    // Only screen new purchases. Always let an authenticated shopper untick a row.
    if (checked) {
      const rows = await db.from("grocery_items")
        .select("id,ingredient_id,product_id,display_name,price_source").in("id", ids);
      if (rows.error || !rows.data) return Response.json({ error: "Провери списъка по-късно." }, { status: 503, headers: noStore });
      const allowed = new Set(rows.data.filter(row => !needsPurchaseReview(row)).map(row => row.id));
      ids = ids.filter(id => allowed.has(id));
      if (!ids.length) continue;
    }
    const { data, error } = await db.from("grocery_items").update({ checked }).in("id", ids).select("id");
    if (error) return Response.json({ error: "Списъкът временно не може да се обнови." }, { status: 503, headers: noStore });
    for (const row of data ?? []) updated.push(row.id as string);
  }
  return Response.json({ updated }, { headers: noStore });
}
