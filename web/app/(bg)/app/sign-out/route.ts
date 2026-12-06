import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { CLEAR_DEVICE_DATA } from "@/lib/userApi";

export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/app/login", request.nextUrl.origin), { status: 303 });
  response.headers.set("cache-control", "no-store");
  for (const [name, value] of Object.entries(CLEAR_DEVICE_DATA)) response.headers.set(name, value);
  const client = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        for (const { name, value, options } of items) response.cookies.set(name, value, options);
      },
    },
  });
  await client.auth.signOut({scope:"local"});
  return response;
}

