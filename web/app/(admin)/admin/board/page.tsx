import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { boardRequest, type BoardSnapshot } from "@/lib/board";
import { redirect } from "next/navigation";
import BoardSubmit from "@/components/BoardSubmit";

export const dynamic = "force-dynamic";
export const metadata = { title: "Expert board" };

async function draftTrend() {
  "use server";
  let status = "queued";
  try { await boardRequest({action: "draft_trend"}); } catch { status = "failed"; }
  revalidatePath("/admin/board");
  redirect(`/admin/board?status=${status}`);
}
async function analyseOperations() {
  "use server";
  let status = "queued";
  try { await boardRequest({action: "analyse_operations"}); } catch { status = "failed"; }
  revalidatePath("/admin/board");
  redirect(`/admin/board?status=${status}`);
}
async function review(form: FormData) {
  "use server";
  const decision = String(form.get("decision"));
  const id = String(form.get("id"));
  if (!/^[a-f0-9-]{36}$/.test(id) || !["approved", "rejected"].includes(decision)) throw new Error("Invalid review");
  let status = "reviewed";
  try { await boardRequest({action: "review_draft", id, decision}); } catch { status = "failed"; }
  revalidatePath("/admin/board");
  redirect(`/admin/board?status=${status}`);
}

export default async function Board({searchParams}: {searchParams: Promise<{status?: string}>}) {
  await requireAdmin();
  const {status} = await searchParams;
  const notice = status === "queued" ? "Queued for administrator review. Nothing has been published."
    : status === "reviewed" ? "Review recorded. Nothing has been published."
      : status === "failed" ? "Request could not be completed. Check service configuration and the daily limit before retrying." : null;
  let data: BoardSnapshot;
  try { data = await boardRequest() as BoardSnapshot; }
  catch { return <div className="wrap admin"><h1>Expert board</h1><p>The protected board service is unavailable. Check its migration and server bridge configuration.</p><a href="/admin">Back to dashboard</a></div>; }
  const usage = data.ceo.usage;
  return <div className="wrap admin">
    <h1>Expert board</h1><p><a href="/admin">Dashboard</a> · Prompt version {data.prompt_version}</p>
    {notice && <p role="status">{notice}</p>}
    <h2>CEO · measured operations</h2>
    <form action={analyseOperations}><BoardSubmit>Request operational briefing</BoardSubmit></form>
    <p>Recorded MRR: €{Number(data.ceo.metrics.mrr_eur).toFixed(2)} · Estimated AI cost (30 days): ${Number(data.ceo.metrics.ai_cost_usd_30d).toFixed(2)}</p>
    <p>Last 24 hours: {usage.reduce((n, r) => n + r.input_tokens, 0)} input tokens, {usage.reduce((n, r) => n + r.output_tokens, 0)} output tokens in {usage.length} calls. Maximum {data.ceo.usage_limit} rows; this may be a truncated sample. Estimates are not invoices.</p>
    <ul>{data.ceo.scrapers.map((r) => <li key={`${r.source}-${r.chain_code}`}>{r.source}/{r.chain_code}: {r.success_rate ?? "unknown"}% success over {r.runs} runs</li>)}</ul>
    <h2>Anomaly tripwire · quarantined prices</h2>
    <ul>{data.ceo.quarantined.map((r) => <li key={r.id}>{r.observed_at}: {r.quarantine_reason}</li>)}</ul>
    <h2>CMO · approval queue</h2>
    <p>Drafts require review. Approval records a decision; publication is a separate action. Uncosted content has no verified local basket or retailer availability.</p>
    <form action={draftTrend}><BoardSubmit>Find public trends and draft</BoardSubmit></form>
    <p>Maximum 3 paid marketing drafts/operational briefings combined per UTC day. Failed attempts consume a slot.</p>
    {data.queue.map((d) => <article className="card" key={d.id}>
      <h3>{d.title}</h3><p>{d.kind.toUpperCase()} · {d.status} · {d.cost_status}</p>
      {d.costing && <p>Modelled pack basket on {d.costing.priced_on}: €{Number(d.costing.total_eur).toFixed(2)} · {Number(d.costing.reference_total_bgn).toFixed(2)} BGN reference conversion. {d.costing.basis}</p>}
      <p style={{whiteSpace: "pre-wrap"}}>{d.body}</p>
      <ul>{d.sources.map((s, i) => <li key={i}>{s.title ?? "Source"}: {s.url}</li>)}</ul>
      {d.status === "pending" && <form action={review}><input type="hidden" name="id" value={d.id}/>
        <BoardSubmit name="decision" value="approved">Approve draft</BoardSubmit>{" "}
        <BoardSubmit name="decision" value="rejected">Reject</BoardSubmit></form>}
    </article>)}
  </div>;
}
