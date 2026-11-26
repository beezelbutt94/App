import type { Metadata } from "next";
import {redirect} from "next/navigation";
import {sessionClient} from "@/lib/supabase";
import { Landing } from "@/components/Landing";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  title: { absolute: "Family meal planner and shopping list for Bulgaria · KoShiYam" },
  description: "Plan your family’s weekly meals around your grocery budget. Explore shopping lists and weekly supermarket offers in Bulgaria.",
  alternates: {
    canonical: "/en",
    languages: { bg: "/", en: "/en" },
  },
};

export default async function Home() {
  const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(user)redirect("/app");
  return <SiteShell lang="en"><Landing lang="en" /></SiteShell>;
}

