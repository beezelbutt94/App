import { SiteShell } from "@/components/SiteShell";
import PasswordResetForm from "@/components/PasswordResetForm";

export const metadata = { title: "Възстановяване на парола | КоШиЯм" };
export default function PasswordResetPage() {
  return <SiteShell lang="bg" alternate="/en/app/password-reset"><PasswordResetForm lang="bg" /></SiteShell>;
}
