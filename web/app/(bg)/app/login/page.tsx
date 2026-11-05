import type { Metadata } from "next";
export const metadata: Metadata = { title: "Вход и регистрация", description: "Влез или създай профил в КоШиЯм, за да видиш менюта и списъци за покупки.", robots: { index: false, follow: false } };
import { SiteShell } from "@/components/SiteShell";
import UserLoginForm from "@/components/UserLoginForm";

export default function LoginPage() {
  return <SiteShell lang="bg" alternate="/en/app/login"><UserLoginForm lang="bg" /></SiteShell>;
}
