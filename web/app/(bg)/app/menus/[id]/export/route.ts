import { NextResponse, type NextRequest } from "next/server";
import { LIST_COLUMNS, listCsv, listItems } from "@/lib/ingredientList";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

/** The menu's list as a spreadsheet file: each ingredient, the amount the recipes need, and whether it is bought. */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!uuid.test(id)) return new NextResponse("Not found", { status: 404 });
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) return new NextResponse("Unauthorized", { status: 401 });

  // Menu visibility is established by the database's own household RLS policy.
  const { data: menu, error: menuError } = await db.from("menus")
    .select("id").eq("id", id).maybeSingle();
  if (menuError) return new NextResponse("Unable to verify permission", { status: 503 });
  if (!menu) return new NextResponse("Not found", { status: 404 });

  const { data, error, count } = await db.from("grocery_items")
    .select(LIST_COLUMNS, { count: "exact" }).eq("menu_id", id).order("id").range(0, 500);
  if (error || data === null || count === null) return new NextResponse("Export unavailable", { status: 503 });
  if (count > data.length) return new NextResponse("Too many list items for a complete CSV export", { status: 422 });
  return new NextResponse(listCsv(listItems(data)), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="koshiyam-groceries-${id}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
