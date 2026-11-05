import { SiteShell } from "@/components/SiteShell";
import UserLoginForm from "@/components/UserLoginForm";

export default function EnglishLoginPage() {
  return <SiteShell lang="en" alternate="/app/login"><UserLoginForm lang="en" /></SiteShell>;
}
