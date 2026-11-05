import { NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

/** Public capability check; identical to admin provider check, but scoped to user routes. */
export async function GET() {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return NextResponse.json({ enabled: false }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
    const data: { external?: { google?: boolean } } = await response.json();
    return NextResponse.json({ enabled: data.external?.google === true }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ enabled: false }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
}
