import { probeQaApi } from "@/lib/qaApiFetch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  const result = await probeQaApi();
  return Response.json(result, {
    headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
    status: result.transport === "disabled" ? 404 : result.transport === "reachable" ? 200 : 503,
  });
}
