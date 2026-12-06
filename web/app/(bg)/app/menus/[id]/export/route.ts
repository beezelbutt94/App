import { needsPurchaseReview, basketWarning } from "@/lib/savedPurchases";
import { NextResponse, type NextRequest } from "next/server";
import { groceryCsv, type ExportLine } from "@/lib/mealPlanView";
import { checkedExportLines, groceryWorkbook } from "@/lib/groceryWorkbook";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const unavailable = (message: string, status: number) => new NextResponse(message, { status, headers: privateHeaders });

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const options = new URL(request.url).searchParams;
  const format = options.get("format") ?? "xlsx";
  const delimiter = options.get("delimiter") ?? "comma";
  if (!["xlsx", "csv"].includes(format) || !["comma", "semicolon"].includes(delimiter)) {
    return unavailable("Unsupported export format", 400);
  }
  const { id } = await context.params;
  if (!uuid.test(id)) return unavailable("Not found", 404);
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) return unavailable("Unauthorized", 401);

  // Menu visibility is established by the database's own household RLS policy.
  const { data: menu, error: menuError } = await db.from("menus")
    .select("id").eq("id", id).maybeSingle();
  if (menuError) return unavailable("Unable to verify permission", 503);
  if (!menu) return unavailable("Not found", 404);

  const { data, error, count } = await db.from("grocery_items")
    .select("ingredient_id,product_id,display_name,quantity_needed,unit,packs,cost_eur,checked,price_source", { count: "exact" })
    .eq("menu_id", id).order("display_name").range(0, 500);
  if (error || data === null || count === null) return unavailable("Export unavailable", 503);
  if (count > data.length) return unavailable("Too many grocery items for a complete export", 422);
  if (data.some(needsPurchaseReview)) return unavailable(basketWarning, 422);
  let file: string | Uint8Array<ArrayBuffer>;
  try {
    const lines = checkedExportLines(data as ExportLine[]);
    file = format === "csv" ? groceryCsv(lines, delimiter === "semicolon" ? ";" : ",") : await groceryWorkbook(lines);
  } catch {
    return unavailable("Export unavailable", 503);
  }
  return new NextResponse(file, {
    status: 200,
    headers: {
      ...privateHeaders,
      "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="koshiyam-groceries-${id}.${format}"`,
    },
  });
}
