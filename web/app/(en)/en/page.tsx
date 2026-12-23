import type { Metadata } from "next";
import {redirect} from "next/navigation";
import {sessionClient} from "@/lib/supabase";
import { Landing } from "@/components/Landing";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  title: { absolute: "Family meal planner and shopping list for Bulgaria · KoShiYam" },
  description: "A free menu and recipe generator. Say who is eating, for how many days and how you eat, and get a menu with recipes and one list of ingredients.",
  alternates: {
    canonical: "/en",
    languages: { bg: "/", en: "/en" },
  },
};

export default async function Home() {
  const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(user)redirect("/app");
  return <SiteShell lang="en"><Landing lang="en" /></SiteShell>;
}

