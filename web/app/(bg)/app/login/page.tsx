import { SiteShell } from "@/components/SiteShell";
import UserLoginForm from "@/components/UserLoginForm";

export default function LoginPage() {
  return <SiteShell lang="bg" alternate="/en/app/login"><UserLoginForm lang="bg" /></SiteShell>;
}
