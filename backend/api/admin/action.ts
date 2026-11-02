import { z } from "zod";
import { requireDashboardAdmin } from "../../src/adminAuth.js";
import { handle, json, readJson } from "../../src/http.js";
import { db, must } from "../../src/supabase.js";

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("resolve_errors"), fingerprint: z.string().min(1).max(512) }),
  z.object({ action: z.literal("resolve_store_request"), id: z.number().int().positive(), status: z.enum(["added", "rejected"]) }),
  z.object({ action: z.literal("resolve_ticket"), id: z.number().int().positive(), note: z.string().max(500).nullable() }),
]);

/** Mutations are individually authorized and limited; no arbitrary SQL or table names from clients. */
export const POST = handle(async (request) => {
  await requireDashboardAdmin(request);
  const body = await readJson(request, Action);
  const database = db();
  if (body.action === "resolve_errors") {
    must(await database.from("app_errors").update({ resolved_at: new Date().toISOString() })
      .eq("fingerprint", body.fingerprint).is("resolved_at", null), "resolve errors");
  } else if (body.action === "resolve_store_request") {
    must(await database.from("store_requests").update({ status: body.status, resolved_at: new Date().toISOString() })
      .eq("id", body.id).eq("status", "open"), "resolve store request");
  } else {
    must(await database.from("support_tickets")
      .update({ status: "resolved", resolved_at: new Date().toISOString(), admin_note: body.note })
      .eq("id", body.id).eq("status", "open"), "resolve support ticket");
  }
  return json({ ok: true });
});
