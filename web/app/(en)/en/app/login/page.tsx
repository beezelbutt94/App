import type { Metadata } from "next";
export const metadata: Metadata = { title: "Log in or sign up", description: "Sign in or create a KoShiYam account to access meal plans and shopping lists.", robots: { index: false, follow: false } };
import { SiteShell } from "@/components/SiteShell";
import UserLoginForm from "@/components/UserLoginForm";

export default function EnglishLoginPage() {
  return <SiteShell lang="en" alternate="/app/login"><UserLoginForm lang="en" /></SiteShell>;
}
