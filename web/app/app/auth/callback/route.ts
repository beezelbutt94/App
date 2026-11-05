import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

/** Public user OAuth callback, separate from administrator access. */
export async function GET(request: NextRequest) {
  const destination = new URL("/app", request.nextUrl.origin);
  const response = NextResponse.redirect(destination, { status: 303 });
  response.headers.set("cache-control", "no-store");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    const url = new URL("/app/login", request.nextUrl.origin);
    url.searchParams.set("error", "oauth");
    return NextResponse.redirect(url, { status: 303 });
  }
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: items => {
        for (const {name,value,options} of items) {
          request.cookies.set(name,value);
          response.cookies.set(name,value,options);
        }
      }
    }
  });
  try {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return response;
  } catch {
    const url = new URL("/app/login", request.nextUrl.origin);
    url.searchParams.set("error", "oauth");
    const failed = NextResponse.redirect(url, { status: 303 });
    for (const cookie of response.cookies.getAll()) failed.cookies.set(cookie);
    return failed;
  }
}
