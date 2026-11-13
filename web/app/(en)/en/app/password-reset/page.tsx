import { SiteShell } from "@/components/SiteShell";
import PasswordResetForm from "@/components/PasswordResetForm";

export const metadata = { title: "Reset your password | KoShiYam", robots: { index: false, follow: false } };
export default function PasswordResetPage() {
  return <SiteShell lang="en" alternate="/app/password-reset"><PasswordResetForm lang="en" /></SiteShell>;
}
