import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { CLEAR_DEVICE_DATA, sameOrigin } from "@/lib/userApi";

export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/app/login", request.nextUrl.origin), { status: 303 });
  response.headers.set("cache-control", "no-store");
  // Any site can make a browser post here. Such a request carries no session cookie, so it signs nobody out, and it
  // must not wipe this site's stored data either (the offline menu and unsent shopping ticks of a signed-in user).
  // Only this site's own sign-out form does both.
  if (!sameOrigin(request)) return response;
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

