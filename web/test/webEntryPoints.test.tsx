import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup as render } from "react-dom/server";
import { PLANS } from "../lib/billingPlans";
import { validatePreferences } from "../lib/onboarding";
import { Landing } from "../components/Landing";
import { HelpPage } from "../components/HelpPage";
import { SiteShell } from "../components/SiteShell";
import AccountSettings from "../components/AccountSettings";
import { generateMetadata as bg } from "../app/(bg)/[doc]/page";
import { generateMetadata as en } from "../app/(en)/en/[doc]/page";

vi.mock("@supabase/ssr", () => ({ createBrowserClient: () => ({}) }));

describe("web installation, billing and legal documents", () => {
  it.each(["bg", "en"] as const)("keeps %s plans reachable when home redirects", lang => {
    const prefix = lang === "bg" ? "" : "/en";
    const html = render(<SiteShell lang={lang}><Landing lang={lang}/></SiteShell>);
    expect(html).toContain(`href="${prefix}/help#billing"`);
    expect(html).toContain(`href="${prefix}/download"`);
    expect(html).not.toMatch(/\.apk|Android/);
    const help = render(<HelpPage lang={lang}/>);
    for (const { amountCents } of Object.values(PLANS)) {
      const amount = amountCents / 100;
      const price = lang === "bg" ? `${amount} €` : `€${amount}`;
      expect(html).toContain(price);
      expect(help).toContain(price);
    }
    expect(help).toContain('id="billing"');
    expect(help).toContain('href="/app/account#account-subscription"');
    expect(help).toContain('href="/app/shopping"');
  });

  it.each(["success", "cancelled"] as const)("does not assert a charge from billing=%s", billing => {
    const html = render(<AccountSettings userId="test" email="user@example.org" pendingEmail={null}
      hasPassword usesGoogle={false} subscription={{kind:"none"}} subscriptionUnavailable
      premium={false} roles={[]} billing={billing}/>);
    expect(html).toContain("Провери статуса на абонамента");
    expect(html).not.toMatch(/Плащането е прието|нищо не е таксувано/);
  });

  it.each(["terms", "refund", "privacy", "eula", "disclaimer"])("keeps draft status consistent for both versions of %s", async doc => {
    const index = doc === "disclaimer";
    for (const [prefix, page] of [["", bg], ["/en", en]] as const) {
      const meta = await page({ params: Promise.resolve({ doc }) });
      expect(meta.robots).toEqual({ index, follow: true });
      expect(meta.alternates?.canonical).toBe(`${prefix}/${doc}`);
      expect(meta.alternates?.languages).toEqual(index ? { bg: "/disclaimer", en: "/en/disclaimer" } : undefined);
    }
  });
});

describe("plant-based preferences", () => {
  it.each(["vegetarian", "vegan"])("requires explicit tofu opt-in for %s", diet => {
    const values = { diet, household_adults: 1, household_children: 0, children_ages: [],
      budget_eur: 60, timeframe_days: 3, meals_per_day: 3, allergies: [], excluded_ingredients: [],
      preferred_store_ids: ["11111111-1111-4111-8111-111111111111"] };
    expect(validatePreferences(values, []).allow_tofu).toBe(false);
    expect(validatePreferences({ ...values, allow_tofu: true }, []).allow_tofu).toBe(true);
  });
});
