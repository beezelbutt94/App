import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import AccountSettings from "@/components/AccountSettings";
import { subscriptionView, type SubscriptionRow } from "@/lib/billingPlans";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Профил и абонамент | КоШиЯм" };

type Props = { searchParams: Promise<{ billing?: string }> };

export default async function AccountPage({ searchParams }: Props) {
  const query = await searchParams;
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");

  const [subscription, premium, roles] = await Promise.all([
    db.from("subscriptions").select("plan,status,current_period_end,cancel_at_period_end,trial_end,initial_paid_at,refunded_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.rpc("my_subscription_active"),
    // Absent on a database that has not had the roles migration yet: then nobody has a role.
    db.from("user_roles").select("role,expires_at"),
  ]);
  const providers = Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers as string[]
    : (user.identities ?? []).map((identity) => identity.provider);
  const now = Date.now();
  const activeRoles = (roles.data ?? []).filter((r) => !r.expires_at || Date.parse(r.expires_at) > now).map((r) => String(r.role));
  const billing = query.billing === "success" || query.billing === "cancelled" || query.billing === "portal" ? query.billing : null;

  return <AppShell lang="bg" userId={user.id}><div className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
    <p><Link href="/app">← Моят ден</Link></p>
    <h1>Профил и абонамент</h1>
    <AccountSettings userId={user.id} email={user.email ?? ""} pendingEmail={user.new_email ?? null} hasPassword={providers.includes("email")}
      usesGoogle={providers.includes("google")} subscription={subscriptionView(subscription.data as SubscriptionRow | null, now)}
      subscriptionUnavailable={Boolean(subscription.error)} premium={premium.data === true} roles={activeRoles} billing={billing} />
  </div></AppShell>;
}
