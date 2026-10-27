import { NextResponse, type NextRequest } from "next/server";
import { sessionClient } from "@/lib/supabase";

/** OAuth / magic-link landing: swap the one-time code for a session cookie. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const target = new URL("/admin", request.nextUrl.origin);
  if (!code) return NextResponse.redirect(new URL("/admin/login?error=1", request.nextUrl.origin));
  const supabase = await sessionClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return NextResponse.redirect(error ? new URL("/admin/login?error=1", request.nextUrl.origin) : target);
}
