import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { adminGate } from "./lib/adminAccess";
import { routeFor } from "./lib/routing";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./lib/config";

export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const decision = routeFor(host, request.nextUrl.pathname, request.nextUrl.search);
  if (decision.kind === "not_found") return new NextResponse("Not found", { status: 404 });
  if (decision.kind === "redirect") return NextResponse.redirect(decision.url, 308);

  const url = request.nextUrl.clone();
  if (decision.kind === "rewrite") url.pathname = decision.path;
  let response = decision.kind === "rewrite" ? NextResponse.rewrite(url) : NextResponse.next({ request });

  // Admin requests: refresh the Supabase session cookie, and turn away anyone who is not an administrator before
  // the page renders (every page and server action also checks again with requireAdmin()).
  if (url.pathname.startsWith("/admin")) {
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
    const target = adminGate(url.pathname, data.user);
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
