import type { Metadata } from "next";
import Link from "next/link";
import { GuideExplorer } from "@/components/GuideExplorer";
import { KoIcon } from "@/components/KoIcon";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  title: "Meal planning and grocery shopping guides",
  description: "Plan family dinners, check the quantities on your grocery list and use what you already have. Start with a seven-day Bulgarian dinner plan for four.",
  alternates: { canonical: "/en/guides", languages: { bg: "/guides", en: "/en/guides" } },
};

export default function GuidesPage() {
  return (
    <SiteShell lang="en" alternate="/guides">
      <section className="ks-blog-hero"><div className="ks-content-width">
        <span className="ks-eyebrow"><KoIcon name="lightbulb" size={18}/>EVERYDAY HELP</span>
        <h1>Meal planning and shopping guides</h1>
        <p>Find practical ways to plan a menu, buy the right quantities and make the most of the food in your kitchen.</p>
        <p><Link href="/en/guides/weekly-meal-plan-for-four">A weekly meal plan for four with one shopping list</Link></p>
      </div></section>
      <div className="ks-blog-panel"><GuideExplorer lang="en"/></div>
    </SiteShell>
  );
}
