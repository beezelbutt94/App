import {redirect} from "next/navigation";
import {sessionClient} from "@/lib/supabase";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Log in or sign up", description: "Sign in or create a KoShiYam account to access meal plans and shopping lists.", robots: { index: false, follow: false } };
import { SiteShell } from "@/components/SiteShell";
import UserLoginForm from "@/components/UserLoginForm";

export default async function EnglishLoginPage() {
  const db=await sessionClient();const {data:{user}}=await db.auth.getUser();if(user)redirect("/app");
  return <SiteShell lang="en" alternate="/app/login"><UserLoginForm lang="en" /></SiteShell>;
}

