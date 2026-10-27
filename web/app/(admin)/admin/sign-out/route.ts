import { NextResponse, type NextRequest } from "next/server";
import { sessionClient } from "@/lib/supabase";

export async function POST(request: NextRequest) {
  const supabase = await sessionClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/admin/login", request.nextUrl.origin), { status: 303 });
}
