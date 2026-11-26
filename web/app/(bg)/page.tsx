import type { Metadata } from "next";
import {redirect} from "next/navigation";
import {sessionClient} from "@/lib/supabase";
import { Landing } from "@/components/Landing";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  title: { absolute: "Седмично меню за семейството и списък за пазаруване · КоШиЯм" },
  description: "Планирай семейните вечери според бюджета си. Виж примерно меню за четирима, общ списък за пазаруване и седмични брошури от магазини в България.",
  alternates: {
    canonical: "/",
    languages: { bg: "/", en: "/en" },
  },
};

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "КоШиЯм",
  alternateName: ["KoShiYam", "Ко Ши Ям?"],
  url: "https://koshiyam.app/",
};

export default async function Home() {
  const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(user)redirect("/app");
  return (
    <SiteShell lang="bg">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website) }} />
      <Landing lang="bg" />
    </SiteShell>
  );
}

