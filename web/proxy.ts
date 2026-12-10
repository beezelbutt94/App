import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { adminGate } from "./lib/adminAccess";
import { routeFor } from "./lib/routing";
import { SUPABASE_ANON_KEY, SUPABASE_URL, WEB_MODE } from "./lib/config";

export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const decision = routeFor(host, request.nextUrl.pathname);
  if (decision.kind === "not_found") return new NextResponse("Not found", { status: 404 });

  const url = request.nextUrl.clone();
  if (decision.kind === "rewrite") url.pathname = decision.path;
  let response = decision.kind === "rewrite" ? NextResponse.rewrite(url) : NextResponse.next({ request });

  // Unbound Preview and local builds may display public pages, but must
  // never refresh real sessions, forward credentials or perform mutations.
  if (WEB_MODE === "public") {
    if (["/app", "/en/app", "/admin"].some(p => url.pathname === p || url.pathname.startsWith(p + "/")) ||
        !["GET", "HEAD"].includes(request.method)) {
      return new NextResponse("Account services require an isolated test deployment.", {
        status: 503, headers: { "Cache-Control": "private, no-store" },
      });
    }
    return response;
  }

  // Refresh sessions for the admin and user web app; protect admin routes separately.
  if (url.pathname.startsWith("/admin") || url.pathname === "/app" || url.pathname.startsWith("/app/") || url.pathname.startsWith("/en/app") || url.pathname === "/" || url.pathname === "/en") {
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = decision.kind === "rewrite" ? NextResponse.rewrite(url, { request }) : NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    const target = url.pathname.startsWith("/admin") ? adminGate(url.pathname, data.user) : null;
    if (target) {
      const redirect = NextResponse.redirect(new URL(target, request.nextUrl.origin));
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|webp|txt|xml)$).*)"],
};
